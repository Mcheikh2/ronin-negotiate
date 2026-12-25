// Tests of bidding strategies, acceptance, bid selection and the opponent models.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  type Action,
  type Agent,
  type TurnState,
  STRATEGIES,
  createAgent,
  createBayesianModel,
  createBoaAgent,
  createDomain,
  createFrequencyModel,
  createRng,
  createUtility,
  decodeOutcome,
  encodeOutcome,
  estimateAll,
  generateScenario,
  pearson,
  runSession,
  timeDependent,
  timeDependentTarget,
} from "../src/index.ts";

describe("time-dependent tactics (Faratin et al. 1998)", () => {
  it("start at Pmax, end at Pmin, and order Boulware > Linear > Conceder in between", () => {
    for (const e of [0.2, 1, 2]) {
      assert.equal(timeDependentTarget(0, e, 0.2, 1), 1);
      assert.ok(Math.abs(timeDependentTarget(1, e, 0.2, 1) - 0.2) < 1e-12);
    }
    for (const t of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      const b = timeDependentTarget(t, 0.2, 0, 1);
      const l = timeDependentTarget(t, 1, 0, 1);
      const c = timeDependentTarget(t, 2, 0, 1);
      assert.ok(b > l && l > c, `t=${t}: ${b} ${l} ${c}`);
      assert.ok(Math.abs(l - (1 - t)) < 1e-12);
    }
  });

  it("never increase over time", () => {
    for (const e of [0.1, 0.5, 1, 3]) {
      let previous = Infinity;
      for (let i = 0; i <= 100; i++) {
        const x = timeDependentTarget(i / 100, e, 0.3, 0.9);
        assert.ok(x <= previous + 1e-15);
        previous = x;
      }
    }
  });

  it("reject invalid parameters", () => {
    assert.throws(() => timeDependent({ e: 0 }), RangeError);
    assert.throws(() => timeDependent({ e: 1, k: 1 }), RangeError);
  });
});

describe("BOA agents", () => {
  const sc = generateScenario(21, { reservation: [0.3, 0.3], issues: [3, 4], values: [3, 6] });

  it("never offer below their reservation value and never accept below it", () => {
    for (const info of STRATEGIES) {
      for (const opponent of STRATEGIES) {
        const agents = [createAgent(info.id, sc.utilities), createAgent(opponent.id, sc.utilities)];
        const r = runSession({ utilities: sc.utilities, agents, deadlineRounds: 40, seed: 3 });
        assert.notEqual(r.endedBy, "error", r.error?.message);
        for (const e of r.trace) {
          const u = sc.utilities[e.party]!.table[e.outcome as number] as number;
          assert.ok(u >= 0.3 - 1e-12, `${info.id} vs ${opponent.id}: party ${e.party} ${e.type} at utility ${u}`);
        }
      }
    }
  });

  it("with discounting, never agree below their discounted reservation value, and walk away when nothing beats it (review)", () => {
    // Before the review fix, 108 of 117 agreements in this setting left a party below its
    // reservation value after discounting (see VERIFICATION.md).
    let agreements = 0;
    let walkAways = 0;
    for (let s = 0; s < 40; s++) {
      const d = generateScenario(`disc-${s}`, { discount: 0.98, reservation: [0.2, 0.3] });
      for (const [x, y] of [["boulware", "conceder"], ["boulware", "boulware"], ["bayesian", "tit-for-tat"]] as const) {
        const r = runSession({ utilities: d.utilities, agents: [createAgent(x), createAgent(y)], deadlineRounds: 60, seed: s });
        assert.notEqual(r.endedBy, "error", r.error?.message);
        for (const e of r.trace) {
          if (e.type !== "offer") continue;
          const u = d.utilities[e.party]!;
          assert.ok(u.realized(e.outcome as number, e.turn) >= u.reservation - 1e-12, `${x} vs ${y}, scenario ${s}: offer below the discounted reservation`);
        }
        if (r.endedBy === "agreement") {
          agreements++;
          r.utilities.forEach((v, p) => assert.ok(v >= d.utilities[p]!.reservation - 1e-12, `${x} vs ${y}, scenario ${s}: party ${p} agreed below its reservation`));
        }
        if (r.endedBy === "walk-away") walkAways++;
      }
    }
    // Both endings occur in this setting (measured when the fix was written: 12 agreements and
    // 108 walk-aways of 120 sessions), so the test exercises both paths.
    assert.ok(agreements > 0 && walkAways > 0, `agreements ${agreements}, walk-aways ${walkAways}`);
  });

  it("accept an offer worth at least their next bid (AC_next)", () => {
    const u0 = sc.utilities[0]!;
    const best = u0.sortedOutcomes()[0] as number;
    // A Boulware agent at time 0 demands its maximum; offering it its best outcome must be accepted.
    const agent = createAgent("boulware");
    const opener: Agent = { name: "o", init() {}, observe() {}, act: (): Action => ({ type: "offer", outcome: best }) };
    const r = runSession({ utilities: [sc.utilities[1]!, u0], agents: [opener, agent], deadlineRounds: 5, seed: 1 });
    assert.equal(r.endedBy, "agreement");
    assert.equal(r.agreement, best);
  });

  it("accept anything above their reservation value on their last turn", () => {
    const u1 = sc.utilities[1]!;
    // An outcome barely above party 1's reservation value: a tit-for-tat agent demands far more,
    // but on the final turn it accepts rather than end with nothing.
    const sorted = u1.sortedOutcomes();
    const su = u1.sortedUtilities();
    let rank = su.length - 1;
    while ((su[rank] as number) < 0.3) rank--;
    const low = sorted[rank] as number;
    const stubborn: Agent = { name: "s", init() {}, observe() {}, act: (): Action => ({ type: "offer", outcome: low }) };
    const tft = createAgent("tit-for-tat");
    const states: TurnState[] = [];
    const watched: Agent = { ...tft, name: tft.name, init: (c) => tft.init(c), observe: (e) => tft.observe(e), act: (s) => (states.push(s), tft.act(s)) };
    const r = runSession({ utilities: sc.utilities, agents: [stubborn, watched], deadlineRounds: 6, seed: 1 });
    assert.equal(r.endedBy, "agreement");
    assert.equal(r.agreementTurn, 11);
    assert.equal(states.at(-1)?.lastTurnForParty, true);
  });

  it("refuse the oracle model without the real utility functions", () => {
    assert.throws(() => createAgent("oracle"), /real utility functions/);
  });

  it("with an oracle, choose the band outcome best for the opponent", () => {
    const agent = createBoaAgent({ name: "o", bidding: timeDependent({ e: 1 }), model: "oracle", oracle: sc.utilities, bandWidth: 0.2 });
    const states: TurnState[] = [];
    let offered = -1;
    const listener: Agent = { name: "l", init() {}, observe: (e) => { if (e.action.type === "offer") offered = e.action.outcome; }, act: (s) => (states.push(s), { type: "end" }) };
    runSession({ utilities: sc.utilities, agents: [agent, listener], deadlineRounds: 5, seed: 1 });
    // At time 0 the band is [1, 1.2] for party 0: among outcomes worth 1 to it, the one best for party 1.
    const u0 = sc.utilities[0]!;
    const u1 = sc.utilities[1]!;
    let best = -1;
    for (let o = 0; o < sc.domain.size; o++) {
      if ((u0.table[o] as number) >= (agent.lastTarget as number) - 1e-9 && (u0.table[o] as number) <= (agent.lastTarget as number) + 0.2 + 1e-9) {
        if (best < 0 || (u1.table[o] as number) > (u1.table[best] as number)) best = o;
      }
    }
    assert.equal(u1.table[offered], u1.table[best]);
  });
});

describe("frequency model", () => {
  const domain = createDomain("f", [
    { name: "a", values: ["0", "1", "2"] },
    { name: "b", values: ["0", "1", "2"] },
    { name: "c", values: ["0", "1", "2"] },
  ]);

  it("raises the weight of the issue the opponent never changes and favours its frequent values", () => {
    const m = createFrequencyModel(domain);
    const rng = createRng(1);
    for (let i = 0; i < 30; i++) m.observe(encodeOutcome(domain, [2, rng.int(3), rng.int(3)]), i / 30);
    const w = m.weights();
    assert.ok(w[0]! > w[1]! && w[0]! > w[2]!, `weights ${w}`);
    const e = m.evaluations();
    assert.equal(e[0]![2], 1);
    assert.ok(e[0]![0]! < 0.1);
    assert.ok(Math.abs(w.reduce((a, b) => a + b, 0) - 1) < 1e-12);
    assert.equal(m.observations, 30);
  });
});

describe("Bayesian model", () => {
  it("learns a conceding opponent's preferences well enough to correlate with them", () => {
    // The opponent offers its outcomes from best to worst, the behaviour the model assumes.
    const correlations: number[] = [];
    for (let s = 0; s < 10; s++) {
      const sc = generateScenario(1000 + s, { issues: [3, 4], values: [3, 5] });
      const truth = sc.utilities[1]!;
      const m = createBayesianModel(sc.domain, { rng: createRng(s) });
      const order = truth.sortedOutcomes();
      const steps = 40;
      for (let i = 0; i < steps; i++) {
        const t = i / (steps - 1);
        // Offer the outcome whose utility is closest to the linear concession curve 1 − 0.5 t.
        const target = 1 - 0.5 * t;
        let pick = order[0] as number;
        for (const o of order) if (Math.abs((truth.table[o] as number) - target) < Math.abs((truth.table[pick] as number) - target)) pick = o;
        m.observe(pick, t);
      }
      correlations.push(pearson(estimateAll(sc.domain, m), truth.table));
      const w = m.weights();
      assert.ok(Math.abs(w.reduce((a, b) => a + b, 0) - 1) < 1e-9);
    }
    const mean = correlations.reduce((a, b) => a + b, 0) / correlations.length;
    // When this test was written the mean was 0.917 (lowest single scenario 0.810).
    assert.ok(mean > 0.8, `mean correlation ${mean}`);
  });

  it("is deterministic for a given stream", () => {
    const sc = generateScenario(4, { issues: [4, 4], values: [7, 7], maxOutcomes: 5000 });
    const run = (): number[] => {
      const m = createBayesianModel(sc.domain, { rng: createRng(9) });
      for (let i = 0; i < 20; i++) m.observe((i * 37) % sc.domain.size, i / 20);
      return m.weights();
    };
    assert.deepEqual(run(), run());
  });
});

describe("utility helpers used by agents", () => {
  it("keep decode/encode consistent for generated domains", () => {
    const sc = generateScenario(8);
    for (let o = 0; o < sc.domain.size; o += 7) assert.equal(encodeOutcome(sc.domain, decodeOutcome(sc.domain, o)), o);
    const u = createUtility(sc.domain, sc.profiles[0]!);
    assert.deepEqual([...u.table], [...sc.utilities[0]!.table]);
  });
});
