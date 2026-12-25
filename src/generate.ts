/**
 * Seeded scenario generation: a random multi-issue domain and one private additive profile per
 * party, with a tunable degree of conflict between the parties.
 *
 * Profiles: weights are a flat Dirichlet draw (normalised exponentials); each issue's value
 * evaluations are uniform draws rescaled so that the best value scores 1 and the worst 0, which
 * makes every party's best outcome worth 1 and worst outcome worth 0.
 * Conflict: party p > 0 mixes its own random profile with the mirror image of an earlier party
 * (that party's weights, and 1 − its evaluations) in proportion ρ. With two parties and ρ = 1 the
 * game is constant-sum (u₂ = 1 − u₁) and every outcome is Pareto-optimal.
 */
import { type Domain, createDomain } from "./domain.ts";
import { type Rng, type Seed, createRng, seedToInt } from "./rng.ts";
import { type AdditiveProfile, type UtilityFunction, createUtility } from "./utility.ts";

export interface ScenarioSpec {
  /** Number of parties. Default 2. */
  readonly parties?: number;
  /** Inclusive range for the number of issues. Default [2, 5]. */
  readonly issues?: readonly [number, number];
  /** Inclusive range for the number of values per issue. Default [2, 7]. */
  readonly values?: readonly [number, number];
  /** Range of the conflict parameter ρ in [0, 1]. Default [0, 1]. */
  readonly opposition?: readonly [number, number];
  /** Range of each party's reservation value. Default [0, 0.3]. */
  readonly reservation?: readonly [number, number];
  /** Largest outcome space allowed; value counts are reduced until the domain fits. Default 10,000. */
  readonly maxOutcomes?: number;
  /** Discount factor applied to every party. Default 1. */
  readonly discount?: number;
}

export interface Scenario {
  readonly seed: number;
  readonly domain: Domain;
  readonly profiles: readonly Required<AdditiveProfile>[];
  readonly utilities: readonly UtilityFunction[];
  /** The conflict parameter used. */
  readonly rho: number;
}

function intIn(rng: Rng, range: readonly [number, number], what: string): number {
  const [lo, hi] = range;
  if (!Number.isInteger(lo) || !Number.isInteger(hi) || lo > hi) throw new RangeError(`bad ${what} range [${lo}, ${hi}]`);
  return lo + rng.int(hi - lo + 1);
}

function floatIn(rng: Rng, range: readonly [number, number], what: string, min: number, max: number): number {
  const [lo, hi] = range;
  if (!(lo >= min && hi <= max && lo <= hi)) throw new RangeError(`bad ${what} range [${lo}, ${hi}], must lie in [${min}, ${max}]`);
  return lo === hi ? lo : rng.range(lo, hi);
}

function randomWeights(rng: Rng, k: number): number[] {
  const raw = Array.from({ length: k }, () => rng.exponential());
  const sum = raw.reduce((a, b) => a + b, 0);
  return raw.map((x) => x / sum);
}

/** Rescales to [0, 1]; returns null when all entries are (nearly) equal. */
function minMax(xs: readonly number[]): number[] | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (const x of xs) {
    if (x < lo) lo = x;
    if (x > hi) hi = x;
  }
  if (hi - lo < 1e-9) return null;
  return xs.map((x) => (x - lo) / (hi - lo));
}

function randomEvaluations(rng: Rng, m: number): number[] {
  for (;;) {
    const e = minMax(Array.from({ length: m }, () => rng.next()));
    if (e) return e;
  }
}

/** Generates one scenario. The same seed and spec always give the same scenario. */
export function generateScenario(seed: Seed, spec: ScenarioSpec = {}): Scenario {
  const parties = spec.parties ?? 2;
  if (!Number.isInteger(parties) || parties < 2 || parties > 8) throw new RangeError(`parties must be an integer in [2, 8], got ${parties}`);
  const maxOutcomes = spec.maxOutcomes ?? 10_000;
  if (!Number.isInteger(maxOutcomes) || maxOutcomes < 4) throw new RangeError(`maxOutcomes must be an integer of at least 4`);
  const discount = spec.discount ?? 1;
  const intSeed = seedToInt(seed);
  const rng = createRng(intSeed);

  const k = intIn(rng, spec.issues ?? [2, 5], "issues");
  if (k < 1 || k > 12) throw new RangeError(`issues must lie in [1, 12], got ${k}`);
  const radices = Array.from({ length: k }, () => intIn(rng, spec.values ?? [2, 7], "values"));
  for (const m of radices) if (m < 2 || m > 255) throw new RangeError(`values per issue must lie in [2, 255], got ${m}`);
  const product = (): number => radices.reduce((a, b) => a * b, 1);
  while (product() > maxOutcomes) {
    let largest = 0;
    for (let i = 1; i < k; i++) if ((radices[i] as number) > (radices[largest] as number)) largest = i;
    if ((radices[largest] as number) <= 2) throw new RangeError(`even two values per issue exceed maxOutcomes = ${maxOutcomes}`);
    radices[largest] = (radices[largest] as number) - 1;
  }
  const domain = createDomain(
    `D${intSeed.toString(16)}`,
    radices.map((m, i) => ({ name: `I${i + 1}`, values: Array.from({ length: m }, (_, v) => `v${v + 1}`) })),
    { maxOutcomes },
  );

  const rho = floatIn(rng, spec.opposition ?? [0, 1], "opposition", 0, 1);
  const reservationRange = spec.reservation ?? [0, 0.3];
  const profiles: Required<AdditiveProfile>[] = [];
  for (let p = 0; p < parties; p++) {
    const ownWeights = randomWeights(rng, k);
    const ownEvals = radices.map((m) => randomEvaluations(rng, m));
    let weights = ownWeights;
    let evaluations = ownEvals;
    if (p > 0 && rho > 0) {
      const mirror = profiles[rng.int(p)] as Required<AdditiveProfile>;
      const mixed = ownWeights.map((w, i) => (1 - rho) * w + rho * (mirror.weights[i] as number));
      const sum = mixed.reduce((a, b) => a + b, 0);
      weights = mixed.map((w) => w / sum);
      evaluations = ownEvals.map((own, i) => {
        const opposite = (mirror.evaluations[i] as number[]).map((e) => 1 - e);
        return minMax(own.map((e, v) => (1 - rho) * e + rho * (opposite[v] as number))) ?? own;
      });
    }
    const reservation = floatIn(rng, reservationRange, "reservation", 0, 0.99);
    profiles.push({ weights, evaluations, reservation, discount });
  }
  const utilities = profiles.map((profile) => createUtility(domain, profile));
  return { seed: intSeed, domain, profiles, utilities, rho };
}

/**
 * Rubinstein's divide-the-pie game on a grid: one issue whose value is party 0's share in
 * `units` steps; party 1 gets the rest. Used to check the protocol against the analytic solution.
 */
export function createPieScenario(units: number, discounts: readonly [number, number]): Scenario {
  if (!Number.isInteger(units) || units < 1 || units > 10_000) throw new RangeError(`units must be an integer in [1, 10000]`);
  const domain = createDomain("Pie", [{ name: "share", values: Array.from({ length: units + 1 }, (_, v) => String(v)) }], {
    maxOutcomes: units + 1,
  });
  const mine = Array.from({ length: units + 1 }, (_, v) => v / units);
  const profiles: Required<AdditiveProfile>[] = [
    { weights: [1], evaluations: [mine], reservation: 0, discount: discounts[0] },
    { weights: [1], evaluations: [mine.map((x) => 1 - x)], reservation: 0, discount: discounts[1] },
  ];
  return { seed: 0, domain, profiles, utilities: profiles.map((p) => createUtility(domain, p)), rho: 1 };
}

/** Party 0's share in the subgame-perfect equilibrium of Rubinstein (1982) when party 0 proposes first. */
export function rubinsteinShare(discount0: number, discount1: number): number {
  if (!(discount0 > 0 && discount0 < 1 && discount1 > 0 && discount1 < 1)) {
    throw new RangeError("Rubinstein's solution needs discount factors strictly between 0 and 1");
  }
  return (1 - discount1) / (1 - discount0 * discount1);
}
