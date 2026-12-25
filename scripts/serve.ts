#!/usr/bin/env node
/**
 * Serves the built demo (dist/site) on http://127.0.0.1:47390/ until Ctrl+C.
 *
 *   node scripts/serve.ts [--port 47390] [--root dist/site]
 *
 * The same file is compiled to dist/serve.js, the package's `ronin-negotiate-demo` command;
 * from either place the default root resolves to dist/site next to it.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { HOST, createStaticServer, parsePort } from "./server.ts";

const argv = process.argv.slice(2);
const here = path.dirname(fileURLToPath(import.meta.url));
const rootArg = argv.indexOf("--root");
const root = rootArg >= 0 ? path.resolve(argv[rootArg + 1] ?? "") : path.resolve(here, "..", "dist", "site");
let port: number;
try {
  port = parsePort(argv);
} catch (err) {
  console.error(`serve: ${(err as Error).message}`);
  process.exit(2);
}
if (!fs.existsSync(path.join(root, "index.html"))) {
  console.error(`serve: ${root} has no index.html; run "npm run build" first`);
  process.exit(1);
}
const server = createStaticServer({ root, port });
server.on("error", (err: NodeJS.ErrnoException) => {
  console.error(err.code === "EADDRINUSE" ? `serve: port ${port} is already in use` : `serve: ${err.message}`);
  process.exit(1);
});
server.listen(port, HOST, () => {
  console.log(`Ronin Negotiate demo: http://${HOST}:${port}/  (serving ${root}; Ctrl+C to stop)`);
});
const stop = (): void => {
  server.close(() => process.exit(0));
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
