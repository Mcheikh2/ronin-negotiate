/**
 * The Stacked Alternating Offers Protocol (SAOP) of Aydoğan, Festen, Hindriks and Jonker (2017),
 * which for two parties is the alternating-offers protocol of Rubinstein (1982) with a deadline.
 *
 * Parties act in a fixed order 0, 1, …, n − 1, 0, 1, … On its turn a party may
 *   - make an offer, which replaces the offer on the table,
 *   - accept the offer on the table (not possible on the very first turn), or
 *   - end the negotiation without agreement (walk away).
 * An offer is agreed when the n − 1 parties after its proposer have all accepted it.
 * The deadline is a number of rounds; one round gives every party one turn.
 * If no offer is agreed by the last turn, every party gets its reservation value.
 */
import { type Domain, type Outcome, isOutcome } from "./domain.ts";
import { type Rng, type Seed, createRng, deriveSeed } from "./rng.ts";
import type { UtilityFunction } from "./utility.ts";

export type Action =
  | { readonly type: "offer"; readonly outcome: Outcome }
  | { readonly type: "accept" }
  | { readonly type: "end" };

/** What an agent knows when the session starts. Only its own utility function is given. */
export interface AgentContext {
  readonly domain: Domain;
  readonly utility: UtilityFunction;
  readonly party: number;
  readonly parties: number;
  readonly deadlineRounds: number;
  readonly totalTurns: number;
  /** The agent's own random stream, derived from the session seed and its party index. */
  readonly rng: Rng;
}

/** The public state at the start of a party's turn. */
export interface TurnState {
  /** Global turn index, 0-based. */
  readonly turn: number;
  /** Round number, 1-based. */
  readonly round: number;
  /** Normalised time in [0, 1]: turn / (totalTurns − 1). */
  readonly time: number;
  /** True when this party will not get another turn before the deadline. */
  readonly lastTurnForParty: boolean;
  readonly currentOffer: Outcome | null;
  readonly currentOfferBy: number | null;
  readonly currentOfferTurn: number | null;
}

/** An action as every other party sees it. Offers in SAOP are public. */
export interface ObservedAction {
  readonly turn: number;
  readonly time: number;
  readonly party: number;
  readonly action: Action;
}

export interface Agent {
  /** A short label for traces and tables. */
  readonly name: string;
  init(context: AgentContext): void;
  /** Called for every action of every other party, in turn order. */
  observe(event: ObservedAction): void;
  act(state: TurnState): Action;
}

export interface TraceEntry {
  readonly turn: number;
  readonly round: number;
  readonly time: number;
  readonly party: number;
  readonly type: Action["type"];
  /** The offered outcome, or for an accept the outcome that was accepted. */
  readonly outcome: Outcome | null;
}

export type EndReason = "agreement" | "deadline" | "walk-away" | "error" | "stopped";

export interface SessionResult {
  readonly endedBy: EndReason;
  readonly agreement: Outcome | null;
  /** Turn at which the agreed offer was made (the discounting exponent). */
  readonly offerTurn: number | null;
  /** Turn of the final accept. */
  readonly agreementTurn: number | null;
  /** Round of the final accept, 1-based. */
  readonly agreementRound: number | null;
  /** Turns played. */
  readonly turns: number;
  /** Normalised time when the session ended. */
  readonly time: number;
  /** Realised utility per party: discounted utility of the agreement, or the reservation value. */
  readonly utilities: readonly number[];
  readonly trace: readonly TraceEntry[];
  /** Set when an agent threw or broke the protocol; the session then ends without agreement. */
  readonly error: { readonly party: number; readonly message: string } | null;
}

export interface SessionOptions {
  readonly utilities: readonly UtilityFunction[];
  readonly agents: readonly Agent[];
  readonly deadlineRounds: number;
  readonly seed: Seed;
  /** Stop after this many turns without ending the negotiation (used to replay a session up to a point). */
  readonly stopAfterTurns?: number;
  /** Called after every turn with the trace entry; agents may be inspected here. */
  readonly onTurn?: (entry: TraceEntry) => void;
}

/** Hard ceiling on rounds, so a typo cannot start a session of a billion turns. */
export const MAX_DEADLINE_ROUNDS = 100_000;

/**
 * Describes anything an agent returned or threw, and never throws itself: agents are trusted code,
 * but a BigInt, a cyclic object, a throwing getter or an object without `toString` must still end
 * the session as an error, not crash the caller (found in review, see VERIFICATION.md).
 */
function describe(value: unknown): string {
  try {
    if (value instanceof Error) return String(value.message);
    if (value === null || (typeof value !== "object" && typeof value !== "function")) return String(value);
    const json = JSON.stringify(value);
    if (json !== undefined) return json.length > 200 ? `${json.slice(0, 200)}…` : json;
  } catch {
    // Fall through to a description that cannot fail.
  }
  return typeof value === "function" ? "a function" : "an object that cannot be shown";
}

/** Runs one negotiation session to its end and returns the full trace. */
export function runSession(options: SessionOptions): SessionResult {
  const { utilities, agents, deadlineRounds } = options;
  const n = agents.length;
  if (n < 2) throw new RangeError("a session needs at least two agents");
  if (utilities.length !== n) throw new RangeError(`expected ${n} utility functions, got ${utilities.length}`);
  if (!Number.isInteger(deadlineRounds) || deadlineRounds < 1 || deadlineRounds > MAX_DEADLINE_ROUNDS) {
    throw new RangeError(`deadlineRounds must be an integer in [1, ${MAX_DEADLINE_ROUNDS}], got ${deadlineRounds}`);
  }
  const domain = (utilities[0] as UtilityFunction).domain;
  for (const u of utilities) if (u.domain !== domain) throw new RangeError("all utility functions must share one domain");

  const totalTurns = deadlineRounds * n;
  const stopAfter = options.stopAfterTurns ?? totalTurns;
  if (!Number.isInteger(stopAfter) || stopAfter < 0) {
    throw new RangeError(`stopAfterTurns must be a non-negative integer, got ${stopAfter}`);
  }
  const timeOf = (turn: number): number => (totalTurns === 1 ? 1 : turn / (totalTurns - 1));
  const trace: TraceEntry[] = [];
  const reservations = utilities.map((u) => u.reservation);

  const finish = (
    endedBy: EndReason,
    turns: number,
    agreement: { outcome: Outcome; offerTurn: number; turn: number } | null,
    error: { party: number; message: string } | null = null,
  ): SessionResult => ({
    endedBy,
    agreement: agreement ? agreement.outcome : null,
    offerTurn: agreement ? agreement.offerTurn : null,
    agreementTurn: agreement ? agreement.turn : null,
    agreementRound: agreement ? Math.floor(agreement.turn / n) + 1 : null,
    turns,
    time: turns === 0 ? 0 : timeOf(turns - 1),
    utilities: agreement ? utilities.map((u) => u.realized(agreement.outcome, agreement.offerTurn)) : reservations,
    trace,
    error,
  });

  for (let p = 0; p < n; p++) {
    try {
      (agents[p] as Agent).init({
        domain,
        utility: utilities[p] as UtilityFunction,
        party: p,
        parties: n,
        deadlineRounds,
        totalTurns,
        rng: createRng(deriveSeed(options.seed, "agent", p)),
      });
    } catch (err) {
      return finish("error", 0, null, { party: p, message: `init failed: ${describe(err)}` });
    }
  }

  let current: Outcome | null = null;
  let currentBy: number | null = null;
  let currentTurn: number | null = null;
  let accepts = 0;

  for (let turn = 0; turn < totalTurns; turn++) {
    if (turn >= stopAfter) return finish("stopped", turn, null);
    const party = turn % n;
    const time = timeOf(turn);
    const state: TurnState = {
      turn,
      round: Math.floor(turn / n) + 1,
      time,
      lastTurnForParty: turn + n >= totalTurns,
      currentOffer: current,
      currentOfferBy: currentBy,
      currentOfferTurn: currentTurn,
    };
    let returned: unknown;
    try {
      returned = (agents[party] as Agent).act(state);
    } catch (err) {
      return finish("error", turn + 1, null, { party, message: `act failed: ${describe(err)}` });
    }
    // Read the returned action exactly once, so that a getter cannot show the checks one value and
    // the session another; the other parties observe a frozen copy of what was checked.
    let type: unknown;
    let offered: unknown;
    try {
      type = (returned as { readonly type?: unknown } | null | undefined)?.type;
      if (type === "offer") offered = (returned as { readonly outcome?: unknown }).outcome;
    } catch (err) {
      return finish("error", turn + 1, null, { party, message: `returned an action that cannot be read: ${describe(err)}` });
    }

    let action: Action;
    let entry: TraceEntry;
    if (type === "offer") {
      if (!isOutcome(domain, offered)) {
        return finish("error", turn + 1, null, { party, message: `offered a value that is not an outcome: ${describe(offered)}` });
      }
      action = Object.freeze({ type: "offer", outcome: offered });
      current = offered;
      currentBy = party;
      currentTurn = turn;
      accepts = 0;
      entry = { turn, round: state.round, time, party, type: "offer", outcome: offered };
    } else if (type === "accept") {
      if (current === null) {
        return finish("error", turn + 1, null, { party, message: "accepted when no offer was on the table" });
      }
      action = Object.freeze({ type: "accept" });
      accepts++;
      entry = { turn, round: state.round, time, party, type: "accept", outcome: current };
    } else if (type === "end") {
      action = Object.freeze({ type: "end" });
      entry = { turn, round: state.round, time, party, type: "end", outcome: null };
    } else {
      return finish("error", turn + 1, null, { party, message: `returned an unknown action: ${describe(returned)}` });
    }

    trace.push(entry);
    options.onTurn?.(entry);
    if (entry.type === "end") return finish("walk-away", turn + 1, null);
    if (entry.type === "accept" && accepts === n - 1) {
      return finish("agreement", turn + 1, { outcome: current as Outcome, offerTurn: currentTurn as number, turn });
    }

    const observed: ObservedAction = { turn, time, party, action };
    for (let p = 0; p < n; p++) {
      if (p === party) continue;
      try {
        (agents[p] as Agent).observe(observed);
      } catch (err) {
        return finish("error", turn + 1, null, { party: p, message: `observe failed: ${describe(err)}` });
      }
    }
  }
  return finish("deadline", totalTurns, null);
}
