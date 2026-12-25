/**
 * A frequency opponent model in the style of the HardHeaded agent (ANAC 2011), as classified
 * under "frequency analysis" in the survey by Baarslag, Hendrikx, Hindriks and Jonker (2016).
 *
 *   - Issue weights: an issue whose value the opponent keeps unchanged between two consecutive
 *     offers is probably important to it, so its weight grows by `learningRate`; weights are then
 *     renormalised to sum to 1.
 *   - Value evaluations: a value the opponent offers often is probably good for it:
 *     eᵢ(v) = (1 + countᵢ(v)) / (1 + maxᵥ countᵢ(v)).
 *
 * The constants are this library's choices, not HardHeaded's exact ones.
 */
import { type Domain, type Outcome, assertOutcome, valueTable } from "../domain.ts";
import type { OpponentModel } from "./model.ts";

export interface FrequencyModelOptions {
  /** Weight added to every unchanged issue per observed offer, before renormalising. Default 0.2 / issues. */
  readonly learningRate?: number;
}

export function createFrequencyModel(domain: Domain, options: FrequencyModelOptions = {}): OpponentModel {
  const k = domain.issues.length;
  const values = valueTable(domain);
  const rate = options.learningRate ?? 0.2 / k;
  if (!Number.isFinite(rate) || rate < 0) throw new RangeError(`learningRate must be a non-negative number, got ${rate}`);
  const weights = new Array<number>(k).fill(1 / k);
  const counts = domain.radices.map((m) => new Array<number>(m).fill(0));
  let previous: Outcome | null = null;
  let observations = 0;
  // Cached evaluations, rebuilt lazily after each observation.
  let evals: number[][] | null = null;

  const evaluations = (): number[][] => {
    if (evals) return evals;
    evals = counts.map((c) => {
      let max = 0;
      for (const x of c) if (x > max) max = x;
      return c.map((x) => (1 + x) / (1 + max));
    });
    return evals;
  };

  return {
    kind: "frequency",
    get observations() {
      return observations;
    },
    observe(outcome: Outcome): void {
      assertOutcome(domain, outcome);
      const base = outcome * k;
      if (previous !== null) {
        const prevBase = previous * k;
        let changed = false;
        for (let i = 0; i < k; i++) {
          if (values[base + i] === values[prevBase + i]) {
            weights[i] = (weights[i] as number) + rate;
            changed = true;
          }
        }
        if (changed) {
          let sum = 0;
          for (const w of weights) sum += w;
          for (let i = 0; i < k; i++) weights[i] = (weights[i] as number) / sum;
        }
      }
      for (let i = 0; i < k; i++) {
        const c = counts[i] as number[];
        const v = values[base + i] as number;
        c[v] = (c[v] as number) + 1;
      }
      previous = outcome;
      observations++;
      evals = null;
    },
    estimate(outcome: Outcome): number {
      assertOutcome(domain, outcome);
      const e = evaluations();
      const base = outcome * k;
      let u = 0;
      for (let i = 0; i < k; i++) u += (weights[i] as number) * ((e[i] as number[])[values[base + i] as number] as number);
      return u;
    },
    weights: () => [...weights],
    evaluations: () => evaluations().map((e) => [...e]),
  };
}
