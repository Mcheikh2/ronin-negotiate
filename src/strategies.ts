/**
 * Named strategies used by the tournaments, the examples and the demo. Each is a BOA agent
 * (see agents/boa.ts) described by a plain, serialisable spec, so a tournament's configuration
 * can be written to JSON and re-run.
 */
import { type BoaAgent, type ModelKind, createBoaAgent } from "./agents/boa.ts";
import { timeDependent, titForTat } from "./agents/bidding.ts";
import type { UtilityFunction } from "./utility.ts";

export type BiddingSpec =
  | { readonly kind: "time-dependent"; readonly e: number; readonly k?: number }
  | { readonly kind: "tit-for-tat"; readonly kick?: number };

export interface AgentSpec {
  readonly bidding: BiddingSpec;
  readonly model?: ModelKind;
  readonly bandWidth?: number;
  readonly maxCandidates?: number;
  /** Options of the Bayesian model (see models/bayesian.ts). */
  readonly bayesian?: { readonly maxHypotheses?: number; readonly sigma?: number; readonly assumedFloor?: number };
  /** Options of the frequency model (see models/frequency.ts). */
  readonly frequency?: { readonly learningRate?: number };
}

export type StrategyId = "boulware" | "linear" | "conceder" | "tit-for-tat" | "frequency" | "bayesian" | "oracle";

export interface StrategyInfo {
  readonly id: StrategyId;
  readonly label: string;
  readonly summary: string;
  readonly spec: AgentSpec;
  /** True for references that use information a real agent does not have. */
  readonly reference: boolean;
}

/** The concession exponent shared by Boulware and the learners, so the learners differ only in bid choice. */
export const BOULWARE_E = 0.2;

export const STRATEGIES: readonly StrategyInfo[] = Object.freeze([
  {
    id: "boulware",
    label: "Boulware",
    summary: `Time-dependent, e = ${BOULWARE_E}: holds near its best outcome and concedes late; random offer inside its band.`,
    spec: { bidding: { kind: "time-dependent", e: BOULWARE_E } },
    reference: false,
  },
  {
    id: "linear",
    label: "Linear",
    summary: "Time-dependent, e = 1: concedes at a constant rate; random offer inside its band.",
    spec: { bidding: { kind: "time-dependent", e: 1 } },
    reference: false,
  },
  {
    id: "conceder",
    label: "Conceder",
    summary: "Time-dependent, e = 2: concedes early; random offer inside its band.",
    spec: { bidding: { kind: "time-dependent", e: 2 } },
    reference: false,
  },
  {
    id: "tit-for-tat",
    label: "Tit-for-tat",
    summary: "Absolute tit-for-tat in its own utility: returns each concession or retreat of the others, one small opening concession.",
    spec: { bidding: { kind: "tit-for-tat", kick: 0.02 } },
    reference: false,
  },
  {
    id: "frequency",
    label: "Frequency learner",
    summary: `Boulware concession (e = ${BOULWARE_E}); offers the outcome in its band that a frequency model rates best for the others.`,
    spec: { bidding: { kind: "time-dependent", e: BOULWARE_E }, model: "frequency" },
    reference: false,
  },
  {
    id: "bayesian",
    label: "Bayesian learner",
    summary: `Boulware concession (e = ${BOULWARE_E}); offers the outcome in its band that a Bayesian model rates best for the others.`,
    spec: { bidding: { kind: "time-dependent", e: BOULWARE_E }, model: "bayesian" },
    reference: false,
  },
  {
    id: "oracle",
    label: "Oracle (reference)",
    summary: `Boulware concession (e = ${BOULWARE_E}); knows the others' real utilities. Not a real agent: an upper reference.`,
    spec: { bidding: { kind: "time-dependent", e: BOULWARE_E }, model: "oracle" },
    reference: true,
  },
]);

export function strategyInfo(id: string): StrategyInfo {
  const info = STRATEGIES.find((s) => s.id === id);
  if (!info) throw new RangeError(`unknown strategy "${id}"; known: ${STRATEGIES.map((s) => s.id).join(", ")}`);
  return info;
}

/** Builds a fresh agent from a spec. `oracle` must hold every party's real utility function when the spec uses the oracle model. */
export function createAgentFromSpec(spec: AgentSpec, name: string, oracle?: readonly UtilityFunction[]): BoaAgent {
  const bidding = spec.bidding.kind === "time-dependent"
    ? timeDependent({ e: spec.bidding.e, k: spec.bidding.k ?? 0 })
    : titForTat({ kick: spec.bidding.kick ?? 0.02 });
  return createBoaAgent({
    name,
    bidding,
    model: spec.model ?? "none",
    bandWidth: spec.bandWidth ?? 0.05,
    maxCandidates: spec.maxCandidates ?? 512,
    ...(oracle ? { oracle } : {}),
    ...(spec.bayesian ? { bayesian: spec.bayesian } : {}),
    ...(spec.frequency ? { frequency: spec.frequency } : {}),
  });
}

/** Builds a fresh agent for a named strategy. */
export function createAgent(id: StrategyId, oracle?: readonly UtilityFunction[]): BoaAgent {
  const info = strategyInfo(id);
  return createAgentFromSpec(info.spec, info.label, oracle);
}
