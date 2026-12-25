// Browser check of the demo's controls: replay buttons, Play/Pause, keyboard, Next seed, the form's
// limits, hostile values in the address bar, the largest settings and narrow screens. It is not
// part of `npm test` because it needs a browser; it was written in the review of 2026-12-25 (see
// VERIFICATION.md), and its last output is in tests/browser/last-run.txt.
//
// Run it against a running demo (`npm start` serves http://127.0.0.1:47390/):
//
//   node tests/browser/demo-controls.mjs [url] [--shots <folder>]
//
// It needs playwright-core, which is not a dependency of this package: install it without saving
// (`npm install --no-save playwright-core`) or set PLAYWRIGHT_CORE to the path of its index.mjs.
// It drives Google Chrome (CHROME_PATH, or the usual install locations) or, failing that, a
// Chromium that Playwright downloaded. Exit code 0 when every check passes, 1 when one fails, 2
// when playwright-core cannot be loaded.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const args = process.argv.slice(2);
const shotsAt = args.indexOf("--shots");
const shotsDir = shotsAt >= 0 ? path.resolve(args[shotsAt + 1] ?? "shots") : null;
const base = args.find((a, i) => !a.startsWith("--") && (shotsAt < 0 || i !== shotsAt + 1)) ?? "http://127.0.0.1:47390/";

let chromium;
try {
  const spec = process.env.PLAYWRIGHT_CORE;
  const mod = spec ? await import(pathToFileURL(path.resolve(spec)).href) : await import("playwright-core");
  chromium = mod.chromium ?? mod.default?.chromium;
} catch {
  chromium = undefined;
}
if (!chromium) {
  console.error("demo-controls: playwright-core not found. Run `npm install --no-save playwright-core` or set PLAYWRIGHT_CORE to its index.mjs.");
  process.exit(2);
}
const executablePath = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].find((p) => p && fs.existsSync(p));

if (shotsDir) fs.mkdirSync(shotsDir, { recursive: true });
const shoot = async (page, name) => {
  if (shotsDir) await page.screenshot({ path: path.join(shotsDir, name) });
};

const results = [];
const record = (name, ok, detail) => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail === undefined ? "" : `  ${JSON.stringify(detail)}`}`);
};

console.log(`demo-controls: ${base} in ${executablePath ?? "Playwright's Chromium"}`);
const browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const problems = [];
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") problems.push(`${m.type()}: ${m.text()}`); });
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  const requests = [];
  page.on("request", (r) => requests.push(r.url()));

  const state = () => page.evaluate(() => {
    const field = (name) => document.querySelector(`[name=${name}]`).value;
    return {
      label: document.getElementById("turn-label").textContent,
      play: document.getElementById("play").textContent,
      hash: location.hash,
      seed: field("seed"), issues: field("issues"), values: field("values"), rounds: field("rounds"),
      rho: field("rho"), a: field("a"), b: field("b"),
      outcome: document.querySelector("#metrics-body tr td")?.textContent,
      facts: document.getElementById("domain-facts").textContent,
    };
  });
  // The label reads "<shown> of <total> moves".
  const shown = (s) => Number(s.label.split(" ")[0]);
  const total = (s) => Number(s.label.split(" of ")[1].split(" ")[0]);
  // The page draws in the next animation frame: wait for two before reading what it shows.
  const settle = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

  // 1. Default load.
  await page.goto(base, { waitUntil: "networkidle" });
  await page.waitForSelector("html[data-ready=true]");
  await page.waitForTimeout(300);
  let s = await state();
  record("default load shows the whole session", shown(s) === total(s) && total(s) > 0, s.label);
  record("default settings", s.seed === "7" && s.a === "bayesian" && s.b === "conceder", { seed: s.seed, a: s.a, b: s.b, outcome: s.outcome });
  const hosts = new Set(requests.map((u) => new URL(u).host));
  record("the page requests only its own origin", hosts.size === 1 && hosts.has(new URL(base).host), [...hosts]);

  // 2. Replay buttons and the Play animation.
  await page.click("#back");
  await settle();
  await page.click("#back");
  await settle();
  s = await state();
  const before = shown(s);
  record("‹ steps one move back (twice)", before === total(s) - 2, s.label);
  await page.click("#forward");
  await settle();
  s = await state();
  record("› steps one move forward", shown(s) === before + 1, s.label);
  await page.click("#play"); // one move before the end: plays the last move
  await page.waitForTimeout(400);
  s = await state();
  record("Play finishes the last move and turns back into Play", shown(s) === total(s) && s.play === "Play", { label: s.label, play: s.play });
  await page.click("#play"); // at the end: starts again from move 0
  await page.waitForTimeout(250);
  s = await state();
  const mid = shown(s);
  record("Play at the end starts again and animates", s.play === "Pause" && mid > 0 && mid < total(s), { label: s.label, play: s.play });
  await page.waitForTimeout(500);
  s = await state();
  record("the animation advances over time", shown(s) > mid, { before: mid, after: s.label });
  await shoot(page, "playing.png");
  await page.click("#play");
  await settle();
  s = await state();
  const paused = shown(s);
  await page.waitForTimeout(400);
  s = await state();
  record("Pause stops the animation", s.play === "Play" && shown(s) === paused, { paused, now: s.label });
  record("the replayed move is kept in the address bar", s.hash.includes(`turn=${paused}`), s.hash);

  // 3. Keyboard, with the focus on the page.
  await page.click("h1");
  await page.keyboard.press("ArrowRight");
  await settle();
  s = await state();
  record("ArrowRight steps forward", shown(s) === paused + 1, s.label);
  await page.keyboard.press("ArrowLeft");
  await settle();
  await page.keyboard.press("ArrowLeft");
  await settle();
  s = await state();
  record("ArrowLeft steps back", shown(s) === paused - 1, s.label);
  await page.keyboard.press(" ");
  await page.waitForTimeout(300);
  s = await state();
  record("Space starts playing", s.play === "Pause", s.play);
  await page.keyboard.press(" ");
  await settle();
  s = await state();
  const afterSpace = shown(s);
  await page.waitForTimeout(300);
  s = await state();
  record("Space again pauses", s.play === "Play" && shown(s) === afterSpace, { play: s.play, label: s.label });

  // 4. Space while a replay button has the focus must do one thing, not two.
  await page.focus("#play");
  const pBefore = await state();
  await page.keyboard.press(" ");
  await page.waitForTimeout(300);
  const pAfter = await state();
  record("Space on the focused Play button toggles once", pAfter.play === "Pause" && shown(pAfter) > shown(pBefore), { before: pBefore.label, after: pAfter.label, play: pAfter.play });
  if ((await state()).play === "Pause") await page.click("#play");
  await page.focus("#forward");
  const fBefore = await state();
  await page.keyboard.press(" ");
  await page.waitForTimeout(300);
  const fAfter = await state();
  record("Space on the focused › button does not both step and play", !(fAfter.play === "Pause" && shown(fAfter) === shown(fBefore) + 1), { before: fBefore.label, after: fAfter.label, play: fAfter.play });
  if ((await state()).play === "Pause") await page.click("#play");

  // 5. Next seed.
  s = await state();
  const seedBefore = Number(s.seed);
  await page.click("#another");
  await page.waitForTimeout(300);
  s = await state();
  record("Next seed moves to the next seed and puts it in the address bar", Number(s.seed) === seedBefore + 1 && s.hash.includes(`seed=${seedBefore + 1}`), { seed: s.seed, hash: s.hash });

  // 6. A value outside the form's range is clamped.
  await page.fill("[name=issues]", "99");
  await page.dispatchEvent("[name=issues]", "change");
  await page.waitForTimeout(300);
  s = await state();
  record("issues = 99 is clamped to 6", s.issues === "6" && s.hash.includes("issues=6"), { issues: s.issues, facts: s.facts });

  // 7. Hostile values in the address bar.
  await page.goto(`${base}#seed=-5&issues=abc&values=1e9&rho=7&rounds=-3&a=%3Cimg%20src%3Dx%3E&b=__proto__&turn=99999999`, { waitUntil: "networkidle" });
  await page.waitForSelector("html[data-ready=true]");
  await page.waitForTimeout(300);
  s = await state();
  record("hostile address-bar values are clamped or replaced by defaults",
    s.seed === "0" && s.issues === "4" && s.values === "7" && s.rho === "1" && s.rounds === "5" && s.a === "bayesian" && s.b === "conceder" && shown(s) === total(s),
    s);
  const imgs = await page.evaluate(() => document.querySelectorAll("img").length);
  record("no element is injected from the address bar", imgs === 0, { imgs });

  // 8. Editing the address bar while the page is open.
  await page.evaluate(() => { location.hash = "seed=3&issues=4&values=6&rho=0.85&rounds=80&a=boulware&b=tit-for-tat"; });
  await page.waitForTimeout(500);
  s = await state();
  record("a new address loads its session", s.seed === "3" && s.a === "boulware" && s.b === "tit-for-tat" && s.rounds === "80", { seed: s.seed, a: s.a, b: s.b, outcome: s.outcome });

  // 9. The largest settings: 6 issues of up to 7 values, 400 rounds, two Bayesian learners; and
  // a domain with no conflict between the parties' gains (rho = 1), where every outcome is on
  // the Pareto frontier.
  // Milliseconds from the change to the second frame after it: the session is computed in the
  // page's own hashchange listener, which runs before this one, and drawn in the next frame.
  const timeLoad = (hash) => page.evaluate((h) => new Promise((resolve) => {
    const t0 = performance.now();
    window.addEventListener("hashchange", () => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve(Math.round(performance.now() - t0))));
    }, { once: true });
    location.hash = h;
  }), hash);
  let ms = await timeLoad("seed=11&issues=6&values=7&rho=0.9&rounds=400&a=bayesian&b=bayesian");
  s = await state();
  record("the largest settings load", s.rounds === "400" && s.issues === "6", { ms, label: s.label, facts: s.facts, outcome: s.outcome });
  const stepMs = await page.evaluate(() => new Promise((resolve) => {
    const t0 = performance.now();
    document.getElementById("back").click();
    requestAnimationFrame(() => requestAnimationFrame(() => resolve(Math.round(performance.now() - t0))));
  }));
  record("one replay step at the largest settings", true, { ms: stepMs });
  ms = await timeLoad("seed=7&issues=6&values=7&rho=1&rounds=60&a=bayesian&b=conceder");
  s = await state();
  record("a domain with every outcome on the frontier loads in under a second", ms < 1000, { ms, facts: s.facts, outcome: s.outcome });

  // 10. Narrow screens: no sideways scrolling, and the figures keep their shape.
  await page.goto(base, { waitUntil: "networkidle" });
  await page.waitForSelector("html[data-ready=true]");
  for (const width of [1000, 700, 420]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(300);
    const overflow = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }));
    record(`no sideways scrolling at ${width} px`, overflow.scroll <= overflow.inner, overflow);
    const shapes = await page.evaluate(() => [...document.querySelectorAll(".figure canvas")]
      .filter((c) => c.clientWidth > 0 && c.width > 0)
      .map((c) => ({ id: c.id, shown: +(c.clientHeight / c.clientWidth).toFixed(3), drawn: +(c.height / c.width).toFixed(3) })));
    const squashed = shapes.filter((f) => Math.abs(f.shown - f.drawn) > 0.02 * f.drawn);
    record(`the figures keep their aspect ratio at ${width} px`, shapes.length > 0 && squashed.length === 0, shapes);
    await shoot(page, `width-${width}.png`);
  }

  record("no console errors or warnings", problems.length === 0, problems);
  await context.close();
} finally {
  await browser.close();
}
const failed = results.filter((r) => !r.ok).length;
console.log(`${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
