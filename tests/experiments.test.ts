/**
 * The experiment script is re-runnable with one command and deterministic: two quick runs into
 * separate folders write byte-identical data and figures. Only results/meta.json and the
 * RESULTS.md copy differ between runs, because they record dates and wall-clock timings.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tmp = fs.mkdtempSync(path.join(root, ".tmp-experiments-"));

const run = (name: string): string => {
  const out = path.join(tmp, name);
  const result = spawnSync(process.execPath, ["experiments/run-all.ts", "--quick", "--out", out], {
    cwd: root,
    encoding: "utf8",
    timeout: 120_000,
  });
  assert.equal(result.status, 0, `run-all failed:\n${result.stdout}\n${result.stderr}`);
  return out;
};

const digests = (dir: string): Map<string, string> => {
  const files = new Map<string, string>();
  for (const sub of ["results", path.join("docs", "figures")]) {
    for (const file of fs.readdirSync(path.join(dir, sub)).sort()) {
      if (file === "meta.json") continue;
      const bytes = fs.readFileSync(path.join(dir, sub, file));
      files.set(path.join(sub, file), createHash("sha256").update(bytes).digest("hex"));
    }
  }
  return files;
};

describe("experiments/run-all.ts --quick", () => {
  after(() => fs.rmSync(tmp, { recursive: true, force: true }));

  it("writes identical data and figures on two runs", () => {
    const a = run("a");
    const b = run("b");
    const da = digests(a);
    const db = digests(b);
    assert.deepEqual([...da.keys()], [
      path.join("results", "e1-sessions.csv"),
      path.join("results", "e1-tournament.json"),
      path.join("results", "e2-models.json"),
      path.join("results", "e3-accuracy.json"),
      path.join("results", "e4-multilateral.json"),
      path.join("results", "e5-opposition.json"),
      path.join("docs", "figures", "fig1-strategies.svg"),
      path.join("docs", "figures", "fig2-models.svg"),
      path.join("docs", "figures", "fig3-accuracy.svg"),
      path.join("docs", "figures", "fig4-opposition.svg"),
    ]);
    assert.deepEqual(da, db);

    const meta = JSON.parse(fs.readFileSync(path.join(a, "results", "meta.json"), "utf8")) as { quick: boolean };
    assert.equal(meta.quick, true);
    const md = fs.readFileSync(path.join(a, "docs", "RESULTS.md"), "utf8");
    assert.match(md, /<!-- BEGIN generated:e1-table -->/);
    assert.doesNotMatch(md, /<!-- BEGIN generated:e1-table -->\s*<!-- END generated:e1-table -->/);
  });
});
