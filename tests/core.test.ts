// Unit tests for the seeded RNG, domains, utility functions and outcome-space analysis.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  analyzeScenario,
  createDomain,
  createRng,
  createUtility,
  decodeOutcome,
  deriveSeed,
  dominates,
  encodeOutcome,
  generateScenario,
  nashProduct,
  paretoFrontier,
  pearson,
  utilityBand,
  valueOf,
} from "../src/index.ts";
import { valueTable } from "../src/domain.ts";

describe("rng", () => {
  it("repeats its sequence for the same seed and differs for another seed", () => {
    const a = createRng(123);
    const b = createRng(123);
    const c = createRng(124);
    const xs = Array.from({ length: 50 }, () => a.next());
    const ys = Array.from({ length: 50 }, () => b.next());
    const zs = Array.from({ length: 50 }, () => c.next());
    assert.deepEqual(xs, ys);
    assert.notDeepEqual(xs, zs);
    for (const x of xs) assert.ok(x >= 0 && x < 1);
  });

  it("accepts string seeds and derives independent child seeds", () => {
    assert.equal(createRng("abc").next(), createRng("abc").next());
    assert.notEqual(deriveSeed(1, "scenario", 0), deriveSeed(1, "scenario", 1));
    assert.notEqual(deriveSeed(1, "a", "b"), deriveSeed(1, "ab"));
    assert.equal(deriveSeed(9, "x", 3), deriveSeed(9, "x", 3));
  });

  it("keeps int() inside its range and rejects bad arguments", () => {
    const r = createRng(5);
    const counts = new Array(6).fill(0);
    for (let i = 0; i < 6000; i++) counts[r.int(6)]++;
    for (const c of counts) assert.ok(c > 800 && c < 1200, `bucket count ${c}`);
    assert.throws(() => r.int(0), RangeError);
    assert.throws(() => r.int(2.5), RangeError);
    assert.throws(() => createRng(Number.NaN), RangeError);
  });
});

describe("domain", () => {
  const domain = createDomain("t", [
    { name: "a", values: ["x", "y", "z"] },
    { name: "b", values: ["p", "q"] },
    { name: "c", values: ["1", "2", "3", "4"] },
  ]);

  it("numbers outcomes in mixed radix and round-trips them", () => {
    assert.equal(domain.size, 24);
    for (let o = 0; o < domain.size; o++) assert.equal(encodeOutcome(domain, decodeOutcome(domain, o)), o);
    assert.deepEqual(decodeOutcome(domain, 0), [0, 0, 0]);
    assert.deepEqual(decodeOutcome(domain, 23), [2, 1, 3]);
  });

  it("builds a value table that agrees with valueOf", () => {
    const table = valueTable(domain);
    for (let o = 0; o < domain.size; o++) {
      for (let i = 0; i < 3; i++) assert.equal(table[o * 3 + i], valueOf(domain, o, i));
    }
  });

  it("rejects malformed domains and oversized outcome spaces", () => {
    assert.throws(() => createDomain("e", []), RangeError);
    assert.throws(() => createDomain("e", [{ name: "a", values: ["only"] }]), RangeError);
    assert.throws(() => createDomain("e", [{ name: "a", values: ["x", "x"] }]), RangeError);
    assert.throws(() => createDomain("e", [{ name: "a", values: ["x", "y"] }, { name: "a", values: ["x", "y"] }]), RangeError);
    const big = Array.from({ length: 20 }, (_, i) => ({ name: `i${i}`, values: ["0", "1"] }));
    assert.throws(() => createDomain("big", big), /more than 100000 outcomes/);
    assert.throws(() => decodeOutcome(domain, 24), RangeError);
    assert.throws(() => decodeOutcome(domain, 1.5), RangeError);
  });
});

describe("utility", () => {
  const domain = createDomain("u", [
    { name: "a", values: ["x", "y"] },
    { name: "b", values: ["p", "q", "r"] },
  ]);
  const u = createUtility(domain, { weights: [0.25, 0.75], evaluations: [[1, 0], [0, 0.5, 1]], reservation: 0.1, discount: 0.9 });

  it("computes additive utilities", () => {
    // outcome (a=x, b=r) = 0.25 * 1 + 0.75 * 1
    assert.equal(u.utility(encodeOutcome(domain, [0, 2])), 1);
    assert.equal(u.utility(encodeOutcome(domain, [1, 1])), 0.375);
    assert.equal(u.utility(encodeOutcome(domain, [1, 0])), 0);
    assert.equal(u.max, 1);
    assert.equal(u.min, 0);
  });

  it("discounts per turn of the agreed offer", () => {
    const o = encodeOutcome(domain, [0, 2]);
    assert.equal(u.realized(o, 0), 1);
    assert.ok(Math.abs(u.realized(o, 2) - 0.81) < 1e-12);
  });

  it("sorts outcomes best first and finds utility bands like a linear scan", () => {
    const order = u.sortedOutcomes();
    const su = u.sortedUtilities();
    for (let r = 1; r < order.length; r++) assert.ok((su[r - 1] as number) >= (su[r] as number));
    const rng = createRng(3);
    for (let trial = 0; trial < 200; trial++) {
      const lo = rng.next();
      const hi = lo + rng.next() * 0.3;
      const [start, end] = utilityBand(su, lo, hi);
      const expected = [...su].filter((x) => x >= lo - 1e-9 && x <= hi + 1e-9).length;
      assert.equal(end - start, expected);
      for (let r = start; r < end; r++) assert.ok((su[r] as number) >= lo - 1e-9 && (su[r] as number) <= hi + 1e-9);
    }
  });

  it("rejects invalid profiles", () => {
    assert.throws(() => createUtility(domain, { weights: [0.5, 0.6], evaluations: [[1, 0], [0, 0.5, 1]] }), /sum to 1/);
    assert.throws(() => createUtility(domain, { weights: [0.5, 0.5], evaluations: [[1, 0], [0, 1]] }), /needs 3 evaluations/);
    assert.throws(() => createUtility(domain, { weights: [0.5, 0.5], evaluations: [[1, 2], [0, 0.5, 1]] }), /\[0, 1\]/);
    assert.throws(() => createUtility(domain, { weights: [1, 0], evaluations: [[1, 0], [0, 0.5, 1]], reservation: 1 }), /reservation/);
    assert.throws(() => createUtility(domain, { weights: [1, 0], evaluations: [[1, 0], [0, 0.5, 1]], discount: 0 }), /discount/);
  });
});

describe("analysis", () => {
  const bruteFrontier = (tables: Float64Array[]): number[] => {
    const size = (tables[0] as Float64Array).length;
    const pts = Array.from({ length: size }, (_, o) => tables.map((t) => t[o] as number));
    return pts.map((p, o) => ({ p, o })).filter(({ p }) => !pts.some((q) => dominates(q, p))).map(({ o }) => o);
  };

  for (const parties of [2, 3]) {
    it(`finds the same Pareto frontier as a brute-force check (${parties} parties, 25 scenarios)`, () => {
      for (let s = 0; s < 25; s++) {
        const sc = generateScenario(deriveSeed("frontier", parties, s), { parties, issues: [2, 3], values: [2, 5] });
        const tables = sc.utilities.map((u) => u.table);
        const fast = [...paretoFrontier(tables)].sort((a, b) => a - b);
        assert.deepEqual(fast, bruteFrontier(tables).sort((a, b) => a - b));
      }
    });
  }

  it("finds the two-party frontier with ties, duplicates and coarse utilities like a brute-force check (review)", () => {
    // Utilities on a coarse grid make many exact ties in either coordinate and many identical points.
    const rng = createRng("ties");
    for (let s = 0; s < 40; s++) {
      const size = 1 + rng.int(300);
      const steps = 1 + rng.int(6);
      const t0 = Float64Array.from({ length: size }, () => rng.int(steps + 1) / steps);
      const t1 = Float64Array.from({ length: size }, () => rng.int(steps + 1) / steps);
      const fast = [...paretoFrontier([t0, t1])].sort((a, b) => a - b);
      assert.deepEqual(fast, bruteFrontier([t0, t1]).sort((a, b) => a - b), `trial ${s}`);
      // Sorted by the first party's utility ascending, as the demo's plot expects.
      const sorted = paretoFrontier([t0, t1]);
      for (let i = 1; i < sorted.length; i++) assert.ok((t0[sorted[i - 1]!] as number) <= (t0[sorted[i]!] as number));
    }
  });

  it("finds the Nash point and maximum welfare that a scan finds", () => {
    for (let s = 0; s < 20; s++) {
      const sc = generateScenario(deriveSeed("nash", s));
      const a = analyzeScenario(sc.utilities);
      const r = sc.utilities.map((u) => u.reservation);
      let best = 0;
      let bestWelfare = -1;
      for (let o = 0; o < sc.domain.size; o++) {
        const p = sc.utilities.map((u) => u.table[o] as number);
        if (p.every((x, i) => x >= (r[i] as number))) best = Math.max(best, nashProduct(p, r));
        bestWelfare = Math.max(bestWelfare, p[0]! + p[1]!);
      }
      assert.ok(a.nash !== null);
      assert.ok(Math.abs(a.nash.product - best) < 1e-12);
      assert.ok(Math.abs(a.maxWelfare.welfare - bestWelfare) < 1e-12);
      // The Nash bargaining solution is Pareto-optimal.
      assert.ok(a.frontier.some((f) => f.utilities.every((x, i) => x === a.nash!.utilities[i])));
    }
  });

  it("puts every outcome on the frontier of a constant-sum game", () => {
    const sc = generateScenario(77, { opposition: [1, 1], reservation: [0, 0] });
    for (let o = 0; o < sc.domain.size; o++) {
      assert.ok(Math.abs((sc.utilities[0]!.table[o] as number) + (sc.utilities[1]!.table[o] as number) - 1) < 1e-9);
    }
    const a = analyzeScenario(sc.utilities);
    assert.equal(a.frontier.length, sc.domain.size);
    assert.ok(a.opposition > 0.6, `opposition ${a.opposition}`);
  });

  it("computes Pearson correlation", () => {
    assert.equal(pearson([1, 2, 3], [2, 4, 6]), 1);
    assert.equal(pearson([1, 2, 3], [3, 2, 1]), -1);
    assert.equal(pearson([1, 1, 1], [1, 2, 3]), 0);
  });
});

describe("scenario generator", () => {
  it("is deterministic and respects its ranges", () => {
    const a = generateScenario(11, { issues: [3, 4], values: [2, 6], reservation: [0.1, 0.2], parties: 3 });
    const b = generateScenario(11, { issues: [3, 4], values: [2, 6], reservation: [0.1, 0.2], parties: 3 });
    assert.deepEqual(a.profiles, b.profiles);
    assert.ok(a.domain.issues.length >= 3 && a.domain.issues.length <= 4);
    for (const r of a.domain.radices) assert.ok(r >= 2 && r <= 6);
    for (const p of a.profiles) {
      assert.ok(p.reservation >= 0.1 && p.reservation <= 0.2);
      assert.ok(Math.abs(p.weights.reduce((x, y) => x + y, 0) - 1) < 1e-9);
      for (const e of p.evaluations) {
        assert.equal(Math.max(...e), 1);
        assert.equal(Math.min(...e), 0);
      }
    }
    assert.equal(a.utilities.length, 3);
  });

  it("shrinks value counts to fit maxOutcomes", () => {
    for (let s = 0; s < 30; s++) {
      const sc = generateScenario(s, { issues: [5, 6], values: [6, 9], maxOutcomes: 2000 });
      assert.ok(sc.domain.size <= 2000);
    }
  });
});
