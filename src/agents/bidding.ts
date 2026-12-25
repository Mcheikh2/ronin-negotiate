/**
 * Bidding strategies decide how much utility an agent demands at each turn (its "target").
 * Which outcome it then offers is chosen by the agent's bid selection (see boa.ts).
 */
import type { AgentContext, ObservedAction, TurnState } from "../protocol.ts";

export interface BiddingStrategy {
  readonly kind: string;
  init(context: AgentContext): void;
  observe(event: ObservedAction): void;
  /** The utility this agent demands for the offer it is about to make. */
  target(state: TurnState): number;
}

/**
 * Faratin, Sierra and Jennings (1998) time-dependent tactic, in utility space:
 *   target(t) = Pmin + (Pmax − Pmin) · (1 − F(t)),  F(t) = k + (1 − k) · t^(1/e).
 * e < 1 is Boulware (holds firm, concedes near the deadline), e = 1 linear, e > 1 Conceder.
 * Pmax is the agent's best utility and Pmin the larger of its reservation value and its worst utility.
 */
export function timeDependentTarget(time: number, e: number, pMin: number, pMax: number, k = 0): number {
  const t = Math.min(1, Math.max(0, time));
  const f = k + (1 - k) * Math.pow(t, 1 / e);
  return pMin + (pMax - pMin) * (1 - f);
}

export interface TimeDependentOptions {
  /** Concession exponent e > 0. */
  readonly e: number;
  /** Initial concession k in [0, 1). Default 0. */
  readonly k?: number;
}

export function timeDependent(options: TimeDependentOptions): BiddingStrategy {
  const { e } = options;
  const k = options.k ?? 0;
  if (!(e > 0) || !Number.isFinite(e)) throw new RangeError(`e must be a positive number, got ${e}`);
  if (!(k >= 0 && k < 1)) throw new RangeError(`k must lie in [0, 1), got ${k}`);
  let pMin = 0;
  let pMax = 1;
  return {
    kind: `time-dependent(e=${e})`,
    init(context: AgentContext): void {
      pMax = context.utility.max;
      pMin = Math.min(pMax, Math.max(context.utility.reservation, context.utility.min));
    },
    observe(): void {},
    target(state: TurnState): number {
      return timeDependentTarget(state.time, e, pMin, pMax, k);
    },
  };
}

export interface TitForTatOptions {
  /** One unilateral concession made at the agent's second bid, so two copies do not stall. Default 0.02. */
  readonly kick?: number;
}

/**
 * A behaviour-dependent (imitative) tactic after Faratin, Sierra and Jennings (1998), applied in
 * the agent's own utility space with a window of one move ("absolute tit-for-tat"): when the offer
 * on the table becomes Δ better for this agent than it was at its previous turn, the agent lowers
 * its demand by Δ; when it becomes worse, the agent raises its demand by the same amount.
 * The demand stays between Pmin and Pmax.
 */
export function titForTat(options: TitForTatOptions = {}): BiddingStrategy {
  const kick = options.kick ?? 0.02;
  if (!(kick >= 0 && kick < 1)) throw new RangeError(`kick must lie in [0, 1), got ${kick}`);
  let pMin = 0;
  let pMax = 1;
  let demand = 1;
  let previous: number | null = null;
  let calls = 0;
  let table: Float64Array = new Float64Array(0);
  let self = -1;
  return {
    kind: "tit-for-tat",
    init(context: AgentContext): void {
      pMax = context.utility.max;
      pMin = Math.min(pMax, Math.max(context.utility.reservation, context.utility.min));
      demand = pMax;
      previous = null;
      calls = 0;
      table = context.utility.table;
      self = context.party;
    },
    observe(): void {},
    target(state: TurnState): number {
      if (state.currentOffer !== null && state.currentOfferBy !== self) {
        const now = table[state.currentOffer] as number;
        if (previous !== null) demand -= now - previous;
        previous = now;
      }
      if (calls === 1) demand -= kick;
      calls++;
      demand = Math.min(pMax, Math.max(pMin, demand));
      return demand;
    },
  };
}
