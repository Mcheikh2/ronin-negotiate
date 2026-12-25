/**
 * Agents built from three parts, after the BOA architecture of Baarslag, Hindriks, Hendrikx,
 * Dirkzwager and Jonker (2014): a Bidding strategy (how much to demand), an Opponent model (what the
 * others probably want) and an Acceptance strategy (when to say yes).
 *
 * Bid selection: the agent looks at every outcome whose utility for itself lies in the band
 * [target, target + bandWidth]. Without an opponent model it picks one at random (from its own
 * seeded stream). With a model it picks the one the model rates best for the other parties
 * (the product of their estimated utilities). If the band is empty it offers the outcome just above it.
 *
 * Acceptance: AC_next (Baarslag, Hindriks and Jonker, 2014): accept the offer on the table if it is
 * worth at least as much as the bid the agent was about to make. On its last turn before the
 * deadline the agent also accepts anything at or above its reservation value, since it will not get
 * another chance to accept.
 *
 * Discounting: every comparison uses the utility an agreement would really bring, u · δ^τ for an
 * offer made at turn τ. The agent never proposes or accepts anything worth less than its
 * reservation value after discounting, and walks away once no outcome can beat it. With δ = 1 (the
 * default, and every experiment) this changes nothing. Added in review: before, agents ignored δ
 * and most agreements in discounted domains left a party below its reservation value.
 */
import type { Outcome } from "../domain.ts";
import type { Agent, AgentContext, Action, ObservedAction, TurnState } from "../protocol.ts";
import { createRng, deriveSeed } from "../rng.ts";
import type { Rng } from "../rng.ts";
import { type UtilityFunction, utilityBand } from "../utility.ts";
import { type BayesianModelOptions, createBayesianModel } from "../models/bayesian.ts";
import { type FrequencyModelOptions, createFrequencyModel } from "../models/frequency.ts";
import type { OpponentModel } from "../models/model.ts";
import { createOracleModel } from "../models/oracle.ts";
import type { BiddingStrategy } from "./bidding.ts";

export type ModelKind = "none" | "frequency" | "bayesian" | "oracle";

export interface BoaOptions {
  readonly name: string;
  readonly bidding: BiddingStrategy;
  readonly model?: ModelKind;
  /** Width of the utility band the agent chooses its offer from. Default 0.05. */
  readonly bandWidth?: number;
  /** Most outcomes rated by the model per bid; larger bands are sampled. Default 512. */
  readonly maxCandidates?: number;
  /** The real utility functions of all parties. Required by, and only used for, the oracle model. */
  readonly oracle?: readonly UtilityFunction[];
  readonly bayesian?: Omit<BayesianModelOptions, "rng">;
  readonly frequency?: FrequencyModelOptions;
}

export interface BoaAgent extends Agent {
  readonly modelKind: ModelKind;
  /** Opponent models by party index; empty without a model. Exposed so that experiments can inspect them. */
  readonly models: ReadonlyMap<number, OpponentModel>;
  /** The target utility of the agent's latest decision, or null before its first turn. */
  readonly lastTarget: number | null;
}

export function createBoaAgent(options: BoaOptions): BoaAgent {
  const modelKind = options.model ?? "none";
  const bandWidth = options.bandWidth ?? 0.05;
  const maxCandidates = options.maxCandidates ?? 512;
  if (!(bandWidth >= 0 && bandWidth <= 1)) throw new RangeError(`bandWidth must lie in [0, 1], got ${bandWidth}`);
  if (!Number.isInteger(maxCandidates) || maxCandidates < 1) throw new RangeError(`maxCandidates must be a positive integer`);
  if (modelKind === "oracle" && !options.oracle) throw new RangeError("the oracle model needs the real utility functions");

  let ctx: AgentContext | null = null;
  let rng: Rng = createRng(0);
  let table: Float64Array = new Float64Array(0);
  let sortedOutcomes: Uint32Array = new Uint32Array(0);
  let sortedUtilities: Float64Array = new Float64Array(0);
  const models = new Map<number, OpponentModel>();
  let lastTarget: number | null = null;

  const selectBid = (target: number): Outcome => {
    const [start, end] = utilityBand(sortedUtilities, target, target + bandWidth);
    if (end <= start) return sortedOutcomes[start > 0 ? start - 1 : 0] as number;
    const count = end - start;
    if (models.size === 0) return sortedOutcomes[start + rng.int(count)] as number;
    let bestRank = -1;
    let bestScore = -Infinity;
    const consider = (rank: number): void => {
      const o = sortedOutcomes[rank] as number;
      let score = 1;
      for (const m of models.values()) score *= m.estimate(o);
      if (score > bestScore || (score === bestScore && rank < bestRank)) {
        bestScore = score;
        bestRank = rank;
      }
    };
    if (count <= maxCandidates) for (let r = start; r < end; r++) consider(r);
    else for (let j = 0; j < maxCandidates; j++) consider(start + rng.int(count));
    return sortedOutcomes[bestRank] as number;
  };

  return {
    name: options.name,
    modelKind,
    models,
    get lastTarget() {
      return lastTarget;
    },
    init(context: AgentContext): void {
      ctx = context;
      rng = context.rng;
      table = context.utility.table;
      sortedOutcomes = context.utility.sortedOutcomes();
      sortedUtilities = context.utility.sortedUtilities();
      lastTarget = null;
      models.clear();
      for (let p = 0; p < context.parties; p++) {
        if (p === context.party) continue;
        if (modelKind === "frequency") models.set(p, createFrequencyModel(context.domain, options.frequency));
        else if (modelKind === "bayesian") {
          const modelRng = createRng(deriveSeed(context.rng.int(0x7fffffff), "bayesian", p));
          models.set(p, createBayesianModel(context.domain, { ...options.bayesian, rng: modelRng }));
        } else if (modelKind === "oracle") {
          const truth = (options.oracle as readonly UtilityFunction[])[p];
          if (!truth || truth.domain !== context.domain) throw new RangeError(`no real utility function for party ${p}`);
          models.set(p, createOracleModel(truth));
        }
      }
      options.bidding.init(context);
    },
    observe(event: ObservedAction): void {
      options.bidding.observe(event);
      if (event.action.type === "offer") models.get(event.party)?.observe(event.action.outcome, event.time);
    },
    act(state: TurnState): Action {
      if (!ctx) throw new Error("act() before init()");
      const utility = ctx.utility;
      const reservation = utility.reservation;
      // What a proposal made now is worth per unit of utility if it is accepted: δ^turn (1 without discounting).
      const factor = utility.discount === 1 ? 1 : Math.pow(utility.discount, state.turn);
      // The undiscounted utility a proposal made now needs in order to beat no agreement.
      const needed = reservation / factor;
      let target = options.bidding.target(state);
      if (target < needed) target = needed;
      lastTarget = target;
      const bid = needed > utility.max ? null : selectBid(target);
      if (state.currentOffer !== null) {
        const offered = utility.realized(state.currentOffer, state.currentOfferTurn ?? state.turn);
        if (offered >= reservation) {
          if (bid === null || offered >= (table[bid] as number) * factor) return { type: "accept" };
          if (state.lastTurnForParty) return { type: "accept" };
        }
      }
      // No outcome proposed from now on can be worth the reservation value: leave.
      if (bid === null) return { type: "end" };
      return { type: "offer", outcome: bid };
    },
  };
}
