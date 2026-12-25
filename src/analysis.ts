/**
 * Outcome-space analysis: the Pareto frontier, the Nash bargaining solution, maximum social
 * welfare and the domain's opposition. These are computed exactly by enumerating the outcome
 * space, which is why domains are bounded in size.
 */
import type { Outcome } from "./domain.ts";
import type { UtilityFunction } from "./utility.ts";

export interface OutcomePoint {
  readonly outcome: Outcome;
  readonly utilities: readonly number[];
}

export interface ScenarioAnalysis {
  readonly parties: number;
  /** Pareto-optimal outcomes. For two parties they are sorted by the first party's utility, ascending. */
  readonly frontier: readonly OutcomePoint[];
  /** The outcome maximising Π (uᵢ − rᵢ) over outcomes every party prefers to no agreement; null if none. */
  readonly nash: (OutcomePoint & { readonly product: number }) | null;
  /** The outcome maximising Σ uᵢ. */
  readonly maxWelfare: OutcomePoint & { readonly welfare: number };
  /** Number of outcomes with uᵢ ≥ rᵢ for every party (the zone of possible agreement). */
  readonly agreeable: number;
  /** Euclidean distance from the all-ones point to the nearest outcome (Baarslag et al.'s "opposition"). */
  readonly opposition: number;
  /** Reservation values, the disagreement point. */
  readonly reservations: readonly number[];
}

const pointOf = (tables: readonly Float64Array[], o: Outcome): number[] => tables.map((t) => t[o] as number);

/** True if a weakly dominates b and is strictly better for at least one party. */
export function dominates(a: readonly number[], b: readonly number[]): boolean {
  let strict = false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] as number;
    const y = b[i] as number;
    if (x < y) return false;
    if (x > y) strict = true;
  }
  return strict;
}

/**
 * Pareto-optimal outcomes of an outcome space given as one utility table per party.
 * Candidates are visited in decreasing order of the utility sum: any outcome that strictly
 * dominates another has a larger sum, so it is visited first, and each candidate only has to be
 * compared with the frontier found so far. Outcomes with identical utility vectors are all kept.
 * Two parties take an exact O(N log N) sweep instead (see paretoFrontier2).
 */
export function paretoFrontier(tables: readonly Float64Array[]): Outcome[] {
  const n = tables.length;
  if (n === 0) throw new RangeError("paretoFrontier needs at least one utility table");
  if (n === 2) return paretoFrontier2(tables[0] as Float64Array, tables[1] as Float64Array);
  const size = (tables[0] as Float64Array).length;
  const sums = new Float64Array(size);
  for (const t of tables) for (let o = 0; o < size; o++) sums[o] = (sums[o] as number) + (t[o] as number);
  const order = new Uint32Array(size);
  for (let o = 0; o < size; o++) order[o] = o;
  order.sort((a, b) => {
    const d = (sums[b] as number) - (sums[a] as number);
    return d !== 0 ? d : a - b;
  });
  const frontier: Outcome[] = [];
  const points: number[][] = [];
  for (let r = 0; r < size; r++) {
    const o = order[r] as number;
    const p = pointOf(tables, o);
    let dominated = false;
    for (const f of points) {
      if (dominates(f, p)) {
        dominated = true;
        break;
      }
    }
    if (!dominated) {
      frontier.push(o);
      points.push(p);
    }
  }
  // Rounding in the sums can, in rare ties, admit a point before its dominator: clean up.
  return frontier.filter((_, i) => !points.some((q, j) => j !== i && dominates(q, points[i] as number[])));
}

/**
 * The two-party frontier in one sweep, O(N log N). Outcomes are sorted by the first party's utility
 * (descending), ties by the second's (descending). An outcome is Pareto-optimal exactly when its
 * second utility is the highest in its group of equal first utilities and strictly higher than every
 * second utility in the groups before it. It compares utilities only (no sums, so no rounding). The
 * general algorithm above is quadratic when most outcomes are Pareto-optimal: about 3 s for the demo's
 * constant-sum domains of 18,750 outcomes (found in review). Same set of outcomes, sorted by the first
 * party's utility ascending (ties: the second party's descending, then the outcome index).
 */
function paretoFrontier2(t0: Float64Array, t1: Float64Array): Outcome[] {
  const size = t0.length;
  const order = new Uint32Array(size);
  for (let o = 0; o < size; o++) order[o] = o;
  order.sort((a, b) => (t0[b] as number) - (t0[a] as number) || (t1[b] as number) - (t1[a] as number) || a - b);
  const keep: Outcome[] = [];
  let bestBefore = -Infinity;
  let r = 0;
  while (r < size) {
    const u0 = t0[order[r] as number] as number;
    const top = t1[order[r] as number] as number;
    let end = r + 1;
    while (end < size && (t0[order[end] as number] as number) === u0) end++;
    if (top > bestBefore) {
      for (let j = r; j < end && (t1[order[j] as number] as number) === top; j++) keep.push(order[j] as number);
      bestBefore = top;
    }
    r = end;
  }
  keep.sort((a, b) => (t0[a] as number) - (t0[b] as number) || (t1[b] as number) - (t1[a] as number) || a - b);
  return keep;
}

/** Euclidean distance between two utility vectors. */
export function distance(a: readonly number[], b: readonly number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    const d = (a[i] as number) - (b[i] as number);
    s += d * d;
  }
  return Math.sqrt(s);
}

/** Distance from a utility vector to the nearest Pareto-optimal outcome. */
export function distanceToFrontier(point: readonly number[], frontier: readonly OutcomePoint[]): number {
  let best = Infinity;
  for (const f of frontier) {
    const d = distance(point, f.utilities);
    if (d < best) best = d;
  }
  return best;
}

/** Π max(0, uᵢ − rᵢ): the Nash product of a utility vector relative to the disagreement point. */
export function nashProduct(utilities: readonly number[], reservations: readonly number[]): number {
  let p = 1;
  for (let i = 0; i < utilities.length; i++) {
    const gain = (utilities[i] as number) - (reservations[i] as number);
    if (gain <= 0) return 0;
    p *= gain;
  }
  return p;
}

/** Analyses the outcome space shared by the given utility functions. */
export function analyzeScenario(utilities: readonly UtilityFunction[]): ScenarioAnalysis {
  if (utilities.length < 2) throw new RangeError("a negotiation needs at least two parties");
  const domain = (utilities[0] as UtilityFunction).domain;
  for (const u of utilities) if (u.domain !== domain) throw new RangeError("all utility functions must share one domain");
  const tables = utilities.map((u) => u.table);
  const reservations = utilities.map((u) => u.reservation);
  const n = tables.length;

  const frontier = paretoFrontier(tables).map((o) => ({ outcome: o, utilities: pointOf(tables, o) }));

  let nash: (OutcomePoint & { product: number }) | null = null;
  let bestWelfare = -Infinity;
  let welfareOutcome = 0;
  let agreeable = 0;
  let opposition = Infinity;
  for (let o = 0; o < domain.size; o++) {
    let welfare = 0;
    let product = 1;
    let acceptable = true;
    let sq = 0;
    for (let i = 0; i < n; i++) {
      const u = (tables[i] as Float64Array)[o] as number;
      welfare += u;
      sq += (1 - u) * (1 - u);
      const gain = u - (reservations[i] as number);
      if (gain < 0) acceptable = false;
      product *= Math.max(0, gain);
    }
    if (welfare > bestWelfare) {
      bestWelfare = welfare;
      welfareOutcome = o;
    }
    if (acceptable) {
      agreeable++;
      if (nash === null || product > nash.product) nash = { outcome: o, utilities: pointOf(tables, o), product };
    }
    const d = Math.sqrt(sq);
    if (d < opposition) opposition = d;
  }

  return {
    parties: n,
    frontier,
    nash,
    maxWelfare: { outcome: welfareOutcome, utilities: pointOf(tables, welfareOutcome), welfare: bestWelfare },
    agreeable,
    opposition,
    reservations,
  };
}

/** Pearson correlation of two equally long series; 0 when either is constant. */
export function pearson(xs: ArrayLike<number>, ys: ArrayLike<number>): number {
  const n = xs.length;
  if (n !== ys.length) throw new RangeError("pearson() needs two series of equal length");
  if (n === 0) return 0;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) {
    mx += xs[i] as number;
    my += ys[i] as number;
  }
  mx /= n;
  my /= n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = (xs[i] as number) - mx;
    const dy = (ys[i] as number) - my;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  if (sxx === 0 || syy === 0) return 0;
  return sxy / Math.sqrt(sxx * syy);
}
