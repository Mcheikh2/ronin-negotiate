// Tests of the stacked alternating offers protocol with scripted agents, and the Rubinstein check.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  type Action,
  type Agent,
  type AgentContext,
  type ObservedAction,
  type TurnState,
  createPieScenario,
  generateScenario,
  runSession,
  rubinsteinShare,
} from "../src/index.ts";

/** An agent that plays a fixed list of actions (then repeats the last) and records what it saw. */
function scripted(actions: Array<Action | ((s: TurnState) => Action)>, log: { seen: ObservedAction[]; states: TurnState[] } = { seen: [], states: [] }): Agent & { log: typeof log } {
  let i = 0;
  return {
    name: "scripted",
    log,
    init(): void {},
    observe(e: ObservedAction): void {
      log.seen.push(e);
    },
    act(s: TurnState): Action {
      log.states.push(s);
      const a = actions[Math.min(i++, actions.length - 1)] as Action | ((s: TurnState) => Action);
      return typeof a === "function" ? a(s) : a;
    },
  };
}

const sc2 = generateScenario(5, { reservation: [0.2, 0.2] });
const sc3 = generateScenario(6, { parties: 3, reservation: [0.1, 0.1] });

describe("SAOP", () => {
  it("agrees when the other party accepts, and reports realised utilities", () => {
    const r = runSession({
      utilities: sc2.utilities,
      agents: [scripted([{ type: "offer", outcome: 3 }]), scripted([{ type: "accept" }])],
      deadlineRounds: 10,
      seed: 1,
    });
    assert.equal(r.endedBy, "agreement");
    assert.equal(r.agreement, 3);
    assert.equal(r.offerTurn, 0);
    assert.equal(r.agreementTurn, 1);
    assert.equal(r.agreementRound, 1);
    assert.deepEqual(r.utilities, sc2.utilities.map((u) => u.table[3]));
  });

  it("needs every other party to accept in multilateral sessions", () => {
    // Party 1 accepts, party 2 counters: the counter-offer resets the accepts.
    const r = runSession({
      utilities: sc3.utilities,
      agents: [
        scripted([{ type: "offer", outcome: 1 }, { type: "accept" }]),
        scripted([{ type: "accept" }, { type: "accept" }]),
        scripted([{ type: "offer", outcome: 2 }]),
      ],
      deadlineRounds: 5,
      seed: 1,
    });
    assert.equal(r.endedBy, "agreement");
    assert.equal(r.agreement, 2);
    assert.equal(r.offerTurn, 2);
    assert.equal(r.agreementTurn, 4);
    assert.deepEqual(r.trace.map((e) => e.type), ["offer", "accept", "offer", "accept", "accept"]);
  });

  it("ends at the deadline with reservation values", () => {
    const r = runSession({
      utilities: sc2.utilities,
      agents: [scripted([{ type: "offer", outcome: 0 }]), scripted([{ type: "offer", outcome: 1 }])],
      deadlineRounds: 4,
      seed: 1,
    });
    assert.equal(r.endedBy, "deadline");
    assert.equal(r.agreement, null);
    assert.equal(r.turns, 8);
    assert.deepEqual(r.utilities, [0.2, 0.2]);
  });

  it("lets a party walk away", () => {
    const r = runSession({
      utilities: sc2.utilities,
      agents: [scripted([{ type: "offer", outcome: 0 }]), scripted([{ type: "end" }])],
      deadlineRounds: 4,
      seed: 1,
    });
    assert.equal(r.endedBy, "walk-away");
    assert.equal(r.turns, 2);
  });

  it("turns protocol violations and exceptions into an error result instead of a crash", () => {
    const cases: Array<[Agent, RegExp]> = [
      [scripted([{ type: "accept" }]), /no offer/],
      [scripted([{ type: "offer", outcome: -1 }]), /not an outcome/],
      [scripted([{ type: "offer", outcome: 0.5 }]), /not an outcome/],
      [scripted([{ type: "offer", outcome: sc2.domain.size }]), /not an outcome/],
      [scripted([{ type: "dance" } as unknown as Action]), /unknown action/],
      [scripted([() => { throw new Error("boom"); }]), /act failed: boom/],
    ];
    for (const [agent, pattern] of cases) {
      const r = runSession({ utilities: sc2.utilities, agents: [agent, scripted([{ type: "accept" }])], deadlineRounds: 3, seed: 1 });
      assert.equal(r.endedBy, "error");
      assert.equal(r.agreement, null);
      assert.match(r.error?.message ?? "", pattern);
      assert.equal(r.error?.party, 0);
    }
  });

  it("reports hostile actions and throws as errors too, and reads an action only once (review)", () => {
    const cyclic: Record<string, unknown> = { type: "dance" };
    cyclic.self = cyclic;
    const cases: Array<[Agent, RegExp]> = [
      [scripted([{ type: 1n } as unknown as Action]), /unknown action/],
      [scripted([cyclic as unknown as Action]), /unknown action: an object that cannot be shown/],
      [scripted([{ get type(): string { throw new Error("getter"); } } as unknown as Action]), /cannot be read: getter/],
      [scripted([() => { throw Object.create(null); }]), /act failed: \{\}/],
      [scripted([() => { throw { toJSON(): never { throw new Error("no"); } }; }]), /act failed: an object that cannot be shown/],
      [scripted([null as unknown as Action]), /unknown action: null/],
    ];
    for (const [agent, pattern] of cases) {
      const r = runSession({ utilities: sc2.utilities, agents: [agent, scripted([{ type: "accept" }])], deadlineRounds: 3, seed: 1 });
      assert.equal(r.endedBy, "error");
      assert.match(r.error?.message ?? "", pattern);
    }
    // A getter that would show the check a valid outcome and the session an invalid one: the
    // protocol reads it once, and that value (3) is what is agreed.
    let reads = 0;
    const flipping = { type: "offer", get outcome(): number { return reads++ === 0 ? 3 : 1e9; } } as unknown as Action;
    const r = runSession({ utilities: sc2.utilities, agents: [scripted([flipping]), scripted([{ type: "accept" }])], deadlineRounds: 3, seed: 1 });
    assert.equal(r.endedBy, "agreement");
    assert.equal(r.agreement, 3);
    assert.equal(reads, 1);
  });

  it("lets the other parties observe a frozen copy of each action", () => {
    const seen: ObservedAction[] = [];
    const watcher: Agent = { name: "w", init() {}, observe: (e) => void seen.push(e), act: () => ({ type: "end" }) };
    runSession({ utilities: sc2.utilities, agents: [scripted([{ type: "offer", outcome: 2 }]), watcher], deadlineRounds: 2, seed: 1 });
    assert.deepEqual(seen[0]?.action, { type: "offer", outcome: 2 });
    assert.ok(Object.isFrozen(seen[0]?.action));
  });

  it("gives each party only the other parties' actions, in order", () => {
    const log0 = { seen: [] as ObservedAction[], states: [] as TurnState[] };
    const log1 = { seen: [] as ObservedAction[], states: [] as TurnState[] };
    runSession({
      utilities: sc2.utilities,
      agents: [scripted([{ type: "offer", outcome: 0 }], log0), scripted([{ type: "offer", outcome: 1 }], log1)],
      deadlineRounds: 3,
      seed: 1,
    });
    assert.deepEqual(log0.seen.map((e) => e.party), [1, 1, 1]);
    assert.deepEqual(log1.seen.map((e) => e.turn), [0, 2, 4]);
    // Normalised time runs from 0 at the first turn to 1 at the last; only the final turn is party 1's last.
    assert.equal(log0.states[0]?.time, 0);
    assert.equal(log1.states.at(-1)?.time, 1);
    assert.deepEqual(log0.states.map((s) => s.lastTurnForParty), [false, false, true]);
    assert.deepEqual(log1.states.map((s) => s.lastTurnForParty), [false, false, true]);
    assert.equal(log1.states[0]?.currentOffer, 0);
    assert.equal(log1.states[0]?.currentOfferBy, 0);
  });

  it("stops early when asked, for replaying a session up to a turn", () => {
    const r = runSession({
      utilities: sc2.utilities,
      agents: [scripted([{ type: "offer", outcome: 0 }]), scripted([{ type: "offer", outcome: 1 }])],
      deadlineRounds: 10,
      seed: 1,
      stopAfterTurns: 5,
    });
    assert.equal(r.endedBy, "stopped");
    assert.equal(r.trace.length, 5);
  });

  it("validates its options", () => {
    const agents = [scripted([{ type: "end" }]), scripted([{ type: "end" }])];
    assert.throws(() => runSession({ utilities: sc2.utilities, agents, deadlineRounds: 0, seed: 1 }), RangeError);
    assert.throws(() => runSession({ utilities: sc2.utilities, agents, deadlineRounds: 1e9, seed: 1 }), RangeError);
    assert.throws(() => runSession({ utilities: sc2.utilities, agents: [agents[0]!], deadlineRounds: 3, seed: 1 }), RangeError);
    assert.throws(() => runSession({ utilities: [sc2.utilities[0]!, sc3.utilities[0]!], agents, deadlineRounds: 3, seed: 1 }), /share one domain/);
    for (const stopAfterTurns of [-1, 2.5, Number.NaN]) {
      assert.throws(() => runSession({ utilities: sc2.utilities, agents, deadlineRounds: 3, seed: 1, stopAfterTurns }), /stopAfterTurns/);
    }
  });
});

describe("Rubinstein (1982) check", () => {
  /**
   * Stationary subgame-perfect strategies on a grid of `units`: always propose your own
   * first-mover share x*, accept any offer worth at least δ · x* to you (what waiting a period gives).
   */
  function speAgent(): Agent {
    let ctx: AgentContext;
    let own = 0;
    return {
      name: "SPE",
      init(c: AgentContext): void {
        ctx = c;
        const d = c.utility.discount;
        const other = (c.party === 0 ? sc.utilities[1] : sc.utilities[0])!.discount;
        own = rubinsteinShare(d, other);
      },
      observe(): void {},
      act(s: TurnState): Action {
        const units = ctx.domain.size - 1;
        if (s.currentOffer !== null) {
          const mine = ctx.utility.table[s.currentOffer] as number;
          if (mine >= ctx.utility.discount * own - 1 / units) return { type: "accept" };
        }
        // Party 0's share on the grid: party 0 asks round(x* · units); party 1 leaves round((1 − x*) · units).
        const party0 = ctx.party === 0 ? Math.round(own * units) : Math.round((1 - own) * units);
        return { type: "offer", outcome: party0 };
      },
    };
  }
  const discounts: [number, number] = [0.9, 0.8];
  const sc = createPieScenario(1000, discounts);

  it("reproduces the immediate agreement at x* = (1 − δ₂)/(1 − δ₁δ₂)", () => {
    const r = runSession({ utilities: sc.utilities, agents: [speAgent(), speAgent()], deadlineRounds: 1000, seed: 1 });
    const x = rubinsteinShare(0.9, 0.8); // 0.2 / 0.28 = 0.714285…
    assert.equal(r.endedBy, "agreement");
    assert.equal(r.offerTurn, 0);
    assert.ok(Math.abs((r.utilities[0] as number) - x) <= 0.5 / 1000 + 1e-12, `share ${r.utilities[0]} vs ${x}`);
    assert.ok(Math.abs((r.utilities[1] as number) - (1 - x)) <= 0.5 / 1000 + 1e-12);
  });

  it("discounts an agreement reached one period later", () => {
    // Party 1 rejects the first offer and proposes; party 0 accepts. The agreed offer was made at turn 1.
    const r = runSession({
      utilities: sc.utilities,
      agents: [scripted([{ type: "offer", outcome: 900 }, { type: "accept" }]), scripted([{ type: "offer", outcome: 600 }])],
      deadlineRounds: 10,
      seed: 1,
    });
    assert.equal(r.offerTurn, 1);
    assert.ok(Math.abs((r.utilities[0] as number) - 0.6 * 0.9) < 1e-12);
    assert.ok(Math.abs((r.utilities[1] as number) - 0.4 * 0.8) < 1e-12);
  });
});
