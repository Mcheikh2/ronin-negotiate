/**
 * The examples run, finish and print the same text on every run (they use fixed seeds).
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const run = (file: string): string => {
  const result = spawnSync(process.execPath, [path.join("examples", file)], { cwd: root, encoding: "utf8", timeout: 60_000 });
  assert.equal(result.status, 0, `${file} failed:\n${result.stderr}`);
  assert.equal(result.stderr, "");
  return result.stdout;
};

describe("examples", () => {
  for (const [file, pattern] of [
    ["bilateral.ts", /^ended by: /m],
    ["tournament.ts", /^Frequency learner\s+30 /m],
    ["swarm-arbitration.ts", /^20 sessions with derived seeds/m],
  ] as const) {
    it(`${file} runs and is deterministic`, () => {
      const a = run(file);
      assert.match(a, pattern);
      assert.equal(run(file), a);
    });
  }
});
