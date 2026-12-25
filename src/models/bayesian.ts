/**
 * A Bayesian opponent model after Hindriks and Tykhonov (2008). Their idea, kept here:
 *   - hypotheses about the opponent's issue-weight ranking and about each issue's evaluation
 *     function, with a prior over them;
 *   - Bayes' rule applied to every offer the opponent makes, with a likelihood that assumes the
 *     opponent concedes over time: an offer made at time t should be worth about U′(t) to it.
 *
 * This library's own choices (the 2008 paper's exact families and constants were not checked):
 *   - weight hypotheses are issue rankings; rank r of k gets weight 2(k − r + 1) / (k(k + 1));
 *   - evaluation hypotheses for an issue are value rankings; rank r of m gets (m − r) / (m − 1);
 *   - when there are more than `maxHypotheses` rankings, a seeded random sample of rankings is used;
 *   - the likelihood is Normal(U_h(offer); U′(t), σ) with U′(t) = 1 − (1 − floor) · t;
 *   - the posterior is factored (one distribution for weights, one per issue) and each factor is
 *     updated with the other factors replaced by their posterior means. This keeps an update
 *     linear in the number of hypotheses instead of exponential in the number of issues.
 */
import { type Domain, type Outcome, assertOutcome, valueTable } from "../domain.ts";
import type { Rng } from "../rng.ts";
import type { OpponentModel } from "./model.ts";

export interface BayesianModelOptions {
  /** Upper bound on hypotheses per factor. Default 720 (all rankings of up to 6 items). */
  readonly maxHypotheses?: number;
  /** Standard deviation of the likelihood. Default 0.15. */
  readonly sigma?: number;
  /** Assumed utility of the opponent's offers at the deadline. Default 0.5. */
  readonly assumedFloor?: number;
  /** Stream used only to sample rankings when there are too many to enumerate. */
  readonly rng: Rng;
}

function factorial(n: number): number {
  let f = 1;
  for (let i = 2; i <= n; i++) f *= i;
  return f;
}

/** Every permutation of 0 … n − 1 in lexicographic order. */
function allPermutations(n: number): number[][] {
  const out: number[][] = [];
  const current = Array.from({ length: n }, (_, i) => i);
  const used = new Array<boolean>(n).fill(false);
  const perm: number[] = [];
  const walk = (): void => {
    if (perm.length === n) {
      out.push([...perm]);
      return;
    }
    for (const x of current) {
      if (used[x]) continue;
      used[x] = true;
      perm.push(x);
      walk();
      perm.pop();
      used[x] = false;
    }
  };
  walk();
  return out;
}

/** Rankings of n items: all of them when there are at most `max`, otherwise `max` distinct random ones. */
function rankings(n: number, max: number, rng: Rng): number[][] {
  if (factorial(n) <= max) return allPermutations(n);
  const seen = new Set<string>();
  const out: number[][] = [];
  let attempts = 0;
  while (out.length < max && attempts < max * 20) {
    attempts++;
    const p = rng.shuffle(Array.from({ length: n }, (_, i) => i));
    const key = p.join(",");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out;
}

/** Normalises log-probabilities in place and returns the probabilities. */
function normalise(logp: Float64Array): Float64Array {
  let max = -Infinity;
  for (const x of logp) if (x > max) max = x;
  let sum = 0;
  const p = new Float64Array(logp.length);
  for (let i = 0; i < logp.length; i++) {
    const v = Math.exp((logp[i] as number) - max);
    p[i] = v;
    sum += v;
  }
  for (let i = 0; i < logp.length; i++) {
    p[i] = (p[i] as number) / sum;
    // Keep the stored log-posterior centred so that it never drifts towards -Infinity.
    logp[i] = (logp[i] as number) - max;
  }
  return p;
}

export function createBayesianModel(domain: Domain, options: BayesianModelOptions): OpponentModel {
  const k = domain.issues.length;
  const values = valueTable(domain);
  const maxH = options.maxHypotheses ?? 720;
  const sigma = options.sigma ?? 0.15;
  const floor = options.assumedFloor ?? 0.5;
  if (!Number.isInteger(maxH) || maxH < 1) throw new RangeError(`maxHypotheses must be a positive integer, got ${maxH}`);
  if (!(sigma > 0)) throw new RangeError(`sigma must be positive, got ${sigma}`);
  if (!(floor >= 0 && floor <= 1)) throw new RangeError(`assumedFloor must lie in [0, 1], got ${floor}`);
  const inv2s2 = 1 / (2 * sigma * sigma);

  // Weight hypotheses: one row of k weights per issue ranking.
  const weightRankings = rankings(k, maxH, options.rng);
  const W = weightRankings.map((ranking) => {
    const w = new Array<number>(k).fill(0);
    ranking.forEach((issue, r) => {
      w[issue] = (2 * (k - r)) / (k * (k + 1));
    });
    return w;
  });
  const logPw = new Float64Array(W.length);
  let Pw = normalise(logPw);

  // Evaluation hypotheses: per issue, one row of evaluations per value ranking.
  const E = domain.radices.map((m) =>
    rankings(m, maxH, options.rng).map((ranking) => {
      const e = new Array<number>(m).fill(0);
      ranking.forEach((value, r) => {
        e[value] = (m - 1 - r) / (m - 1);
      });
      return e;
    }),
  );
  const logPe = E.map((h) => new Float64Array(h.length));
  let Pe = logPe.map((l) => normalise(l));

  let Wbar = new Array<number>(k).fill(0);
  let Ebar = domain.radices.map((m) => new Array<number>(m).fill(0));
  const refreshMeans = (): void => {
    Wbar = new Array<number>(k).fill(0);
    W.forEach((w, h) => {
      const p = Pw[h] as number;
      for (let i = 0; i < k; i++) Wbar[i] = (Wbar[i] as number) + p * (w[i] as number);
    });
    Ebar = E.map((hyps, i) => {
      const m = domain.radices[i] as number;
      const mean = new Array<number>(m).fill(0);
      const probs = Pe[i] as Float64Array;
      hyps.forEach((e, h) => {
        const p = probs[h] as number;
        for (let v = 0; v < m; v++) mean[v] = (mean[v] as number) + p * (e[v] as number);
      });
      return mean;
    });
  };
  refreshMeans();

  let observations = 0;

  return {
    kind: "bayesian",
    get observations() {
      return observations;
    },
    observe(outcome: Outcome, time: number): void {
      assertOutcome(domain, outcome);
      const t = Math.min(1, Math.max(0, time));
      const predicted = 1 - (1 - floor) * t;
      const base = outcome * k;
      const offered = Array.from({ length: k }, (_, i) => values[base + i] as number);
      const eOffered = offered.map((v, i) => (Ebar[i] as number[])[v] as number);

      // Weights, with each issue's evaluation replaced by its posterior mean.
      W.forEach((w, h) => {
        let u = 0;
        for (let i = 0; i < k; i++) u += (w[i] as number) * (eOffered[i] as number);
        const d = u - predicted;
        logPw[h] = (logPw[h] as number) - d * d * inv2s2;
      });
      // Evaluations, issue by issue, with the weights and the other issues at their posterior means.
      let total = 0;
      for (let i = 0; i < k; i++) total += (Wbar[i] as number) * (eOffered[i] as number);
      E.forEach((hyps, i) => {
        const wi = Wbar[i] as number;
        const rest = total - wi * (eOffered[i] as number);
        const v = offered[i] as number;
        const lp = logPe[i] as Float64Array;
        hyps.forEach((e, h) => {
          const d = rest + wi * (e[v] as number) - predicted;
          lp[h] = (lp[h] as number) - d * d * inv2s2;
        });
      });
      Pw = normalise(logPw);
      Pe = logPe.map((l) => normalise(l));
      refreshMeans();
      observations++;
    },
    estimate(outcome: Outcome): number {
      assertOutcome(domain, outcome);
      const base = outcome * k;
      let u = 0;
      for (let i = 0; i < k; i++) u += (Wbar[i] as number) * ((Ebar[i] as number[])[values[base + i] as number] as number);
      return u;
    },
    weights: () => [...Wbar],
    evaluations: () => Ebar.map((e) => [...e]),
  };
}
