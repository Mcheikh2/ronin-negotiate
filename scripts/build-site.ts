/**
 * Assembles dist/site: the demo's HTML, CSS and fonts, the compiled scripts (already emitted to
 * dist/site/js by `tsc -p tsconfig.site.json`) and the measured figures from docs/figures.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const site = path.join(root, "dist", "site");

if (!fs.existsSync(path.join(site, "js", "demo", "app.js"))) {
  console.error("build-site: dist/site/js/demo/app.js is missing; run tsc -p tsconfig.site.json first");
  process.exit(1);
}

const copy = (from: string, to: string): void => {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
};

for (const file of ["style.css", "fonts.css", "favicon.svg"]) copy(path.join(root, "demo", file), path.join(site, file));
for (const file of fs.readdirSync(path.join(root, "demo", "fonts"))) {
  copy(path.join(root, "demo", "fonts", file), path.join(site, "fonts", file));
}
const figures = path.join(root, "docs", "figures");
for (const file of fs.readdirSync(figures).filter((f) => f.endsWith(".svg"))) copy(path.join(figures, file), path.join(site, "figures", file));
// The measured figures are inlined into the page so that they are set in the page's own STIX
// Two Text (an SVG loaded through <img> cannot use the page's web fonts). They use presentation
// attributes only, never style attributes, so the inline copies pass the server's CSP.
const html = fs
  .readFileSync(path.join(root, "demo", "index.html"), "utf8")
  .replace(/<img src="figures\/([\w-]+\.svg)"[^>]*>/g, (_match, name: string) => {
    const file = path.join(figures, name);
    if (!fs.existsSync(file)) throw new Error(`build-site: ${name} is missing; run npm run experiments`);
    return fs.readFileSync(file, "utf8").replace(/^<\?xml[^>]*>\s*/, "").trim();
  });
fs.writeFileSync(path.join(site, "index.html"), html);
copy(path.join(root, "LICENSE"), path.join(site, "LICENSE.txt"));
copy(path.join(root, "THIRD_PARTY_NOTICES.md"), path.join(site, "THIRD_PARTY_NOTICES.txt"));

const count = (dir: string): number =>
  fs.readdirSync(dir, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? count(path.join(dir, e.name)) : 1), 0);
console.log(`build-site: ${count(site)} files in ${path.relative(root, site)}`);
