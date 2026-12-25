/**
 * Opponent models estimate another party's utility function from the offers it makes.
 * They are the "O" of the BOA architecture (Baarslag et al., 2014): bidding strategy,
 * opponent model, acceptance strategy.
 */
import type { Domain, Outcome } from "../domain.ts";

export interface OpponentModel {
  /** Short name for tables, e.g. "frequency". */
  readonly kind: string;
  /** Feed one offer made by the modelled party at normalised time `time`. */
  observe(outcome: Outcome, time: number): void;
  /** Estimated utility of `outcome` for the modelled party, in [0, 1]. */
  estimate(outcome: Outcome): number;
  /** Estimated issue weights (sum 1). */
  weights(): number[];
  /** Estimated value evaluations per issue, each in [0, 1]. */
  evaluations(): number[][];
  /** Number of offers observed so far. */
  readonly observations: number;
}

/** Estimated utility of every outcome under an additive model (weights · evaluations). */
export function estimateAll(domain: Domain, model: OpponentModel): Float64Array {
  const w = model.weights();
  const e = model.evaluations();
  const k = domain.issues.length;
  const out = new Float64Array(domain.size);
  const digits = new Array<number>(k).fill(0);
  for (let o = 0; o < domain.size; o++) {
    let u = 0;
    for (let i = 0; i < k; i++) u += (w[i] as number) * ((e[i] as number[])[digits[i] as number] as number);
    out[o] = u;
    for (let i = k - 1; i >= 0; i--) {
      const next = (digits[i] as number) + 1;
      if (next < (domain.radices[i] as number)) {
        digits[i] = next;
        break;
      }
      digits[i] = 0;
    }
  }
  return out;
}
