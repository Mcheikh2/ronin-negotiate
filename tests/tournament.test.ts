// Tournament tests, including the determinism contract: same seed, same output, byte for byte.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import {
  STRATEGIES,
  type TournamentConfig,
  pairMatrix,
  runTournament,
  seatings,
  summarizeEntrants,
  validateConfig,
} from "../src/index.ts";

const entrants = STRATEGIES.map((s) => ({ id: s.id, label: s.label, spec: s.spec }));
const config = (seed: number, parties = 2): TournamentConfig => ({
  name: "test",
  seed,
  scenarios: 3,
  scenarioSpec: { parties, issues: [2, 4], values: [2, 5] },
  deadlineRounds: 30,
  entrants,
});
const sha = (x: unknown): string => createHash("sha256").update(JSON.stringify(x)).digest("hex");

describe("tournaments", () => {
  it("produce identical output for the same seed (determinism)", () => {
    const a = runTournament(config(2026));
    const b = runTournament(config(2026));
    assert.equal(sha(a), sha(b));
    assert.equal(a.sessions.length, 3 * 7 * 7);
  });

  it("produce different output for another seed", () => {
    assert.notEqual(sha(runTournament(config(2026))), sha(runTournament(config(2027))));
  });

  it("are deterministic with three parties too", () => {
    const a = runTournament({ ...config(5, 3), entrants: entrants.slice(0, 4) });
    const b = runTournament({ ...config(5, 3), entrants: entrants.slice(0, 4) });
    assert.equal(sha(a), sha(b));
    // Multisets of size 3 from 4 entrants with repetition: C(6, 3) = 20 per scenario.
    assert.equal(a.sessions.length, 3 * 20);
    for (const s of a.sessions) assert.equal(s.metrics.utilities.length, 3);
  });

  it("rotate seats across scenarios in multilateral tournaments", () => {
    const c = { ...config(1, 3), entrants: entrants.slice(0, 3), selfPlay: false };
    assert.deepEqual(seatings(c, 0), [[0, 1, 2]]);
    assert.deepEqual(seatings(c, 1), [[1, 2, 0]]);
    assert.deepEqual(seatings(c, 2), [[2, 0, 1]]);
  });

  it("summarise entrants and pairs consistently", () => {
    const r = runTournament(config(9));
    const summary = summarizeEntrants(r);
    assert.equal(summary.length, entrants.length);
    for (const s of summary) {
      // Each entrant meets 7 opponents in 2 seat orders, minus the duplicate self-play order: 13 sessions per scenario.
      assert.equal(s.sessions, 3 * 13);
      assert.ok(s.agreementRate >= 0 && s.agreementRate <= 1);
    }
    const cells = pairMatrix(r);
    assert.equal(cells.length, entrants.length * entrants.length);
    for (const c of cells) assert.equal(c.sessions, c.row === c.column ? 3 : 6);
  });

  it("validate their configuration", () => {
    assert.throws(() => validateConfig({ ...config(1), scenarios: 0 }), RangeError);
    assert.throws(() => validateConfig({ ...config(1), entrants: [] }), RangeError);
    assert.throws(() => validateConfig({ ...config(1), entrants: [entrants[0]!, entrants[0]!] }), /unique/);
    assert.throws(() => validateConfig({ ...config(1), parties: 3 }), /disagree/);
    assert.throws(() => validateConfig({ ...config(1, 3), entrants: entrants.slice(0, 2), selfPlay: false }), RangeError);
  });
});
