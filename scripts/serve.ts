/**
 * A small static file server for the browser demo. It binds to 127.0.0.1 only and serves the
 * built site (dist/site) read-only: GET and HEAD, a fixed list of file types, no directory
 * listings, no dotfiles, no path that leaves the site folder (also through symbolic links),
 * and only requests whose Host header names this server (a guard against DNS rebinding).
 *
 *   node scripts/serve.ts [--port 47390] [--root dist/site]
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const HOST = "127.0.0.1";
export const DEFAULT_PORT = 47390;

const TYPES: Readonly<Record<string, string>> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml; charset=utf-8",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  "Content-Security-Policy":
    "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
  "X-Frame-Options": "DENY",
  "Cache-Control": "no-cache",
};

/**
 * Maps a request target to a file inside `root`, or null when the request must be refused.
 * Pure apart from reading the file system's real paths; exported for the tests.
 */
export function resolveRequestPath(root: string, target: string): string | null {
  if (!target.startsWith("/") || target.startsWith("//")) return null;
  let pathname: string;
  try {
    pathname = new URL(target, "http://127.0.0.1").pathname;
  } catch {
    return null;
  }
  const segments: string[] = [];
  for (const raw of pathname.split("/")) {
    if (raw === "") continue;
    let segment: string;
    try {
      segment = decodeURIComponent(raw);
    } catch {
      return null;
    }
    // No parent references, no hidden files, no separators or drive letters smuggled in a segment.
    if (segment === "." || segment === ".." || segment.startsWith(".")) return null;
    if (/[\\/:\0]/.test(segment) || /[\u0000-\u001f\u007f]/.test(segment)) return null;
    segments.push(segment);
  }
  const realRoot = fs.realpathSync(root);
  const inside = (p: string): boolean => p.startsWith(realRoot + path.sep);
  // Follows symbolic links and junctions, then checks that the target is still inside the root.
  const realFile = (p: string): string | null => {
    try {
      const real = fs.realpathSync(p);
      return inside(real) && fs.statSync(real).isFile() ? real : null;
    } catch {
      return null;
    }
  };
  let candidate = path.join(realRoot, ...segments);
  let real: string | null = null;
  try {
    const stat = fs.statSync(candidate);
    if (stat.isDirectory()) candidate = path.join(candidate, "index.html");
  } catch {
    return null;
  }
  real = realFile(candidate);
  if (!real) return null;
  if (!(path.extname(real).toLowerCase() in TYPES)) return null;
  return real;
}

export interface ServerOptions {
  readonly root: string;
  readonly port: number;
}

export function createStaticServer(options: ServerOptions): http.Server {
  const allowedHosts = new Set([`${HOST}:${options.port}`, `localhost:${options.port}`]);
  return http.createServer((req, res) => {
    const send = (status: number, body: string, extra: Record<string, string> = {}): void => {
      res.writeHead(status, { ...SECURITY_HEADERS, "Content-Type": "text/plain; charset=utf-8", ...extra });
      res.end(req.method === "HEAD" ? undefined : body);
    };
    if (!allowedHosts.has(String(req.headers.host ?? "").toLowerCase())) return send(421, "Misdirected request\n");
    if (req.method !== "GET" && req.method !== "HEAD") return send(405, "Method not allowed\n", { Allow: "GET, HEAD" });
    const file = resolveRequestPath(options.root, req.url ?? "/");
    if (!file) return send(404, "Not found\n");
    const type = TYPES[path.extname(file).toLowerCase()] as string;
    fs.readFile(file, (err, data) => {
      if (err) return send(404, "Not found\n");
      res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": type, "Content-Length": String(data.length) });
      res.end(req.method === "HEAD" ? undefined : data);
    });
  });
}

function parsePort(argv: readonly string[]): number {
  const i = argv.indexOf("--port");
  if (i < 0) return DEFAULT_PORT;
  const value = Number(argv[i + 1]);
  if (!Number.isInteger(value) || value < 1024 || value > 65535) {
    throw new RangeError(`--port needs an integer between 1024 and 65535, got "${argv[i + 1] ?? ""}"`);
  }
  return value;
}

function main(): void {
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
}

if (import.meta.main) main();
