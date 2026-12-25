/**
 * Private preferences: linear additive utility functions u(ω) = Σᵢ wᵢ · eᵢ(ωᵢ), a reservation
 * value (the utility of no agreement) and a discount factor per turn.
 */
import { type Domain, type Outcome, assertOutcome, valueTable } from "./domain.ts";

export interface AdditiveProfile {
  /** One weight per issue, non-negative, summing to 1. */
  readonly weights: readonly number[];
  /** Per issue, one evaluation per value, each in [0, 1]. */
  readonly evaluations: readonly (readonly number[])[];
  /** Utility of ending without agreement, in [0, 1). Default 0. */
  readonly reservation?: number;
  /**
   * Discount factor δ in (0, 1]: an agreement on an offer made at turn τ (0-based) is worth
   * u(ω) · δ^τ. Default 1 (no discounting). Applied per turn, as in Rubinstein's model where
   * every proposal is one period.
   */
  readonly discount?: number;
}

export interface UtilityFunction {
  readonly domain: Domain;
  readonly profile: Required<AdditiveProfile>;
  /** Utility of every outcome, indexed by outcome. */
  readonly table: Float64Array;
  readonly reservation: number;
  readonly discount: number;
  readonly max: number;
  readonly min: number;
  utility(outcome: Outcome): number;
  /** Utility of an agreement on an offer made at turn `offerTurn`, after discounting. */
  realized(outcome: Outcome, offerTurn: number): number;
  /** Outcomes sorted from best to worst for this party (ties: lower outcome index first). */
  sortedOutcomes(): Uint32Array;
  /** `table` values in the order of `sortedOutcomes()` (non-increasing). */
  sortedUtilities(): Float64Array;
}

const EPS = 1e-9;

/** Checks a profile against its domain and fills the defaults. Throws a RangeError naming the problem. */
export function validateProfile(domain: Domain, profile: AdditiveProfile): Required<AdditiveProfile> {
  const k = domain.issues.length;
  if (profile.weights.length !== k) throw new RangeError(`expected ${k} weights, got ${profile.weights.length}`);
  let sum = 0;
  for (const w of profile.weights) {
    if (!Number.isFinite(w) || w < 0) throw new RangeError(`weights must be finite and non-negative, got ${w}`);
    sum += w;
  }
  if (Math.abs(sum - 1) > 1e-6) throw new RangeError(`weights must sum to 1, got ${sum}`);
  if (profile.evaluations.length !== k) throw new RangeError(`expected ${k} evaluation lists, got ${profile.evaluations.length}`);
  profile.evaluations.forEach((evals, i) => {
    const m = domain.radices[i] as number;
    if (evals.length !== m) throw new RangeError(`issue "${domain.issues[i]?.name}" needs ${m} evaluations, got ${evals.length}`);
    for (const e of evals) {
      if (!Number.isFinite(e) || e < 0 || e > 1) throw new RangeError(`evaluations must lie in [0, 1], got ${e}`);
    }
  });
  const reservation = profile.reservation ?? 0;
  if (!Number.isFinite(reservation) || reservation < 0 || reservation >= 1) {
    throw new RangeError(`reservation must lie in [0, 1), got ${reservation}`);
  }
  const discount = profile.discount ?? 1;
  if (!Number.isFinite(discount) || discount <= 0 || discount > 1) {
    throw new RangeError(`discount must lie in (0, 1], got ${discount}`);
  }
  return {
    weights: [...profile.weights],
    evaluations: profile.evaluations.map((e) => [...e]),
    reservation,
    discount,
  };
}

/** Builds a utility function and precomputes the utility of every outcome. */
export function createUtility(domain: Domain, profile: AdditiveProfile): UtilityFunction {
  const p = validateProfile(domain, profile);
  const k = domain.issues.length;
  const values = valueTable(domain);
  const table = new Float64Array(domain.size);
  let max = -Infinity;
  let min = Infinity;
  for (let o = 0; o < domain.size; o++) {
    let u = 0;
    const base = o * k;
    for (let i = 0; i < k; i++) {
      u += (p.weights[i] as number) * ((p.evaluations[i] as number[])[values[base + i] as number] as number);
    }
    // Clamp rounding noise so that utilities stay inside [0, 1].
    if (u > 1) u = 1;
    if (u < 0) u = 0;
    table[o] = u;
    if (u > max) max = u;
    if (u < min) min = u;
  }

  let sorted: Uint32Array | null = null;
  let sortedU: Float64Array | null = null;
  const ensureSorted = (): void => {
    if (sorted) return;
    const order = new Uint32Array(domain.size);
    for (let o = 0; o < domain.size; o++) order[o] = o;
    order.sort((a, b) => {
      const d = (table[b] as number) - (table[a] as number);
      return d !== 0 ? d : a - b;
    });
    const su = new Float64Array(domain.size);
    for (let r = 0; r < order.length; r++) su[r] = table[order[r] as number] as number;
    sorted = order;
    sortedU = su;
  };

  return Object.freeze({
    domain,
    profile: p,
    table,
    reservation: p.reservation,
    discount: p.discount,
    max,
    min,
    utility(outcome: Outcome): number {
      assertOutcome(domain, outcome);
      return table[outcome] as number;
    },
    realized(outcome: Outcome, offerTurn: number): number {
      assertOutcome(domain, outcome);
      const u = table[outcome] as number;
      return p.discount === 1 ? u : u * Math.pow(p.discount, offerTurn);
    },
    sortedOutcomes(): Uint32Array {
      ensureSorted();
      return sorted as Uint32Array;
    },
    sortedUtilities(): Float64Array {
      ensureSorted();
      return sortedU as Float64Array;
    },
  });
}

/**
 * Rank positions in a list sorted best-first: returns [lo, hi) such that every rank r in that
 * range has a utility in [low, high] (with a small tolerance for rounding).
 */
export function utilityBand(sortedU: Float64Array, low: number, high: number): [number, number] {
  // First rank whose utility is <= high (the list is non-increasing).
  let lo = 0;
  let hi = sortedU.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if ((sortedU[mid] as number) > high + EPS) lo = mid + 1;
    else hi = mid;
  }
  const start = lo;
  // First rank whose utility is < low.
  lo = start;
  hi = sortedU.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if ((sortedU[mid] as number) >= low - EPS) lo = mid + 1;
    else hi = mid;
  }
  return [start, lo];
}
