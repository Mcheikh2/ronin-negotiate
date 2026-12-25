/**
 * Measures of one negotiation session against its scenario's analysis.
 */
import { type ScenarioAnalysis, distance, distanceToFrontier, nashProduct } from "./analysis.ts";
import type { EndReason, SessionResult } from "./protocol.ts";

export interface SessionMetrics {
  readonly agreement: boolean;
  readonly endedBy: EndReason;
  /** Realised utility per party (the reservation value without agreement). */
  readonly utilities: readonly number[];
  /** Sum of the realised utilities. */
  readonly socialWelfare: number;
  /** Π (uᵢ − rᵢ), zero without agreement. */
  readonly nashProduct: number;
  /** Nash product divided by the largest one in the scenario; null when no outcome beats every reservation value. */
  readonly nashRatio: number | null;
  /** Social welfare divided by the scenario's maximum social welfare. */
  readonly welfareRatio: number;
  /** Euclidean distance in utility space to the nearest Pareto-optimal outcome; agreements only. */
  readonly paretoDistance: number | null;
  /** Euclidean distance to the Nash bargaining solution; agreements only. */
  readonly nashDistance: number | null;
  /** Round of agreement (1-based); agreements only. */
  readonly round: number | null;
  /** Normalised time when the session ended. */
  readonly time: number;
  readonly turns: number;
  readonly offers: number;
}

export function measureSession(result: SessionResult, analysis: ScenarioAnalysis): SessionMetrics {
  const utilities = result.utilities;
  const agreement = result.agreement !== null;
  const welfare = utilities.reduce((a, b) => a + b, 0);
  const product = agreement ? nashProduct(utilities, analysis.reservations) : 0;
  const nashMax = analysis.nash?.product ?? 0;
  return {
    agreement,
    endedBy: result.endedBy,
    utilities,
    socialWelfare: welfare,
    nashProduct: product,
    nashRatio: nashMax > 0 ? product / nashMax : null,
    welfareRatio: analysis.maxWelfare.welfare > 0 ? welfare / analysis.maxWelfare.welfare : 0,
    paretoDistance: agreement ? distanceToFrontier(utilities, analysis.frontier) : null,
    nashDistance: agreement && analysis.nash ? distance(utilities, analysis.nash.utilities) : null,
    round: result.agreementRound,
    time: result.time,
    turns: result.turns,
    offers: result.trace.filter((e) => e.type === "offer").length,
  };
}

export interface Stat {
  readonly n: number;
  readonly mean: number;
  /** Half-width of a normal-approximation 95 % interval: 1.96 standard errors. */
  readonly ci95: number;
}

/** Mean and 95 % interval half-width of the finite values in `xs`; n = 0 gives NaN. */
export function stat(xs: ReadonlyArray<number | null>): Stat {
  const v = xs.filter((x): x is number => x !== null && Number.isFinite(x));
  const n = v.length;
  if (n === 0) return { n: 0, mean: Number.NaN, ci95: Number.NaN };
  const mean = v.reduce((a, b) => a + b, 0) / n;
  if (n === 1) return { n, mean, ci95: Number.NaN };
  const variance = v.reduce((a, b) => a + (b - mean) * (b - mean), 0) / (n - 1);
  return { n, mean, ci95: 1.96 * Math.sqrt(variance / n) };
}
