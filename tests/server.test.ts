/**
 * The demo's static server: which request targets map to a file, and how the server answers
 * foreign Host headers, other methods and refused paths. The HTTP tests listen on 127.0.0.1:47391.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { createStaticServer, HOST, resolveRequestPath } from "../scripts/server.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const site = path.join(here, "fixtures", "site");
const realSite = fs.realpathSync(site);
const TEST_PORT = 47391;

describe("resolveRequestPath", () => {
  const ok = (target: string, file: string): void => {
    assert.equal(resolveRequestPath(site, target), path.join(realSite, file), target);
  };
  const refused = (target: string): void => {
    assert.equal(resolveRequestPath(site, target), null, target);
  };

  it("maps the root and folders to index.html and files to themselves", () => {
    ok("/", "index.html");
    ok("/index.html", "index.html");
    ok("/js/app.js", path.join("js", "app.js"));
    ok("/index.html?seed=3#turn=4", "index.html");
  });

  it("never leaves the site folder", () => {
    refused("/../outside.txt");
    refused("/%2e%2e/outside.txt");
    refused("/js/%2e%2e%2f%2e%2e%2foutside.txt");
    refused("/..%5coutside.txt");
    refused("/..\\..\\outside.txt");
    refused("/C:%5cWindows%5cwin.ini");
  });

  it("refuses dotfiles, unknown types, missing files and folders without an index", () => {
    refused("/.hidden.txt");
    refused("/notes.md");
    refused("/missing.html");
    refused("/js");
  });

  it("refuses malformed and non-path targets", () => {
    refused("//evil.example/index.html");
    refused("http://127.0.0.1/index.html");
    refused("*");
    refused("/%E0%A4%A");
    refused("/%00index.html");
    refused("/index.html%0a");
  });

  it("refuses a link inside the site that points outside it", (t) => {
    const tmp = fs.mkdtempSync(path.join(here, "..", ".tmp-server-"));
    try {
      const root = path.join(tmp, "site");
      fs.mkdirSync(root);
      fs.copyFileSync(path.join(site, "index.html"), path.join(root, "index.html"));
      try {
        fs.symlinkSync(path.join(here, "fixtures"), path.join(root, "link"), "junction");
      } catch (err) {
        t.skip(`cannot create a link here: ${(err as Error).message}`);
        return;
      }
      assert.ok(fs.existsSync(path.join(root, "link", "outside.txt")), "the link resolves");
      assert.equal(resolveRequestPath(root, "/link/outside.txt"), null);
      assert.equal(resolveRequestPath(root, "/index.html"), path.join(fs.realpathSync(root), "index.html"));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

interface Reply {
  readonly status: number;
  readonly headers: http.IncomingHttpHeaders;
  readonly body: string;
}

const request = (method: string, target: string, host = `${HOST}:${TEST_PORT}`): Promise<Reply> =>
  new Promise((resolve, reject) => {
    const req = http.request({ host: HOST, port: TEST_PORT, method, path: target, headers: { Host: host } }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk: string) => (body += chunk));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
    });
    req.on("error", reject);
    req.end();
  });

describe("createStaticServer", () => {
  const server = createStaticServer({ root: site, port: TEST_PORT });

  before(async () => {
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(TEST_PORT, HOST, () => resolve());
    });
  });
  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("listens on the loopback address only", () => {
    const address = server.address() as AddressInfo;
    assert.equal(address.address, "127.0.0.1");
    assert.equal(address.port, TEST_PORT);
  });

  it("serves files with their type and the security headers", async () => {
    const page = await request("GET", "/");
    assert.equal(page.status, 200);
    assert.equal(page.headers["content-type"], "text/html; charset=utf-8");
    assert.match(page.body, /fixture page/);
    assert.match(String(page.headers["content-security-policy"]), /default-src 'none'; script-src 'self'/);
    assert.equal(page.headers["x-content-type-options"], "nosniff");
    assert.equal(page.headers["x-frame-options"], "DENY");
    const script = await request("GET", "/js/app.js", `localhost:${TEST_PORT}`);
    assert.equal(script.status, 200);
    assert.equal(script.headers["content-type"], "text/javascript; charset=utf-8");
  });

  it("answers HEAD without a body", async () => {
    const head = await request("HEAD", "/");
    assert.equal(head.status, 200);
    assert.equal(head.body, "");
    assert.ok(Number(head.headers["content-length"]) > 0);
  });

  it("refuses foreign Host headers, other methods and refused paths", async () => {
    assert.equal((await request("GET", "/", "evil.example")).status, 421);
    assert.equal((await request("GET", "/", `127.0.0.1:${TEST_PORT + 1}`)).status, 421);
    const post = await request("POST", "/");
    assert.equal(post.status, 405);
    assert.equal(post.headers.allow, "GET, HEAD");
    for (const target of ["/.hidden.txt", "/notes.md", "/%2e%2e/outside.txt", "/missing.html"]) {
      const reply = await request("GET", target);
      assert.equal(reply.status, 404, target);
      assert.doesNotMatch(reply.body, /outside the site root|hidden file/);
    }
  });
});
