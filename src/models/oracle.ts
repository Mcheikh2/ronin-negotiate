/**
 * The oracle "model" knows the opponent's real utility function. No real agent has this; it is a
 * reference that bounds what a perfect opponent model could achieve, as in Baarslag et al.'s
 * measurements of opponent models. Results that use it are labelled "oracle" everywhere.
 */
import { type Outcome, assertOutcome } from "../domain.ts";
import type { UtilityFunction } from "../utility.ts";
import type { OpponentModel } from "./model.ts";

export function createOracleModel(truth: UtilityFunction): OpponentModel {
  let observations = 0;
  return {
    kind: "oracle",
    get observations() {
      return observations;
    },
    observe(outcome: Outcome): void {
      assertOutcome(truth.domain, outcome);
      observations++;
    },
    estimate(outcome: Outcome): number {
      assertOutcome(truth.domain, outcome);
      return truth.table[outcome] as number;
    },
    weights: () => [...truth.profile.weights],
    evaluations: () => truth.profile.evaluations.map((e) => [...e]),
  };
}
