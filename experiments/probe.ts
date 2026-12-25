/**
 * Experiment E3: how accurate are the opponent models over time?
 *
 * A passive probe sits in seat 0. It never accepts, and every turn it repeats the same offer: the
 * outcome worst for the opponent, worth less than the opponent's reservation value, so the opponent
 * never accepts it and every session runs to the deadline (no survivor bias at late checkpoints).
 * The probe is a measuring instrument: it uses the opponent's real utility only to pick that offer.
 * It feeds every offer of the opponent (seat 1) to a frequency model and to a Bayesian model side by
 * side. At fixed points of normalised time it measures the Pearson correlation between each model's
 * estimate and the opponent's real utility over the whole outcome space (the accuracy measure used
 * by Baarslag et al.). Time-dependent opponents ignore the offers they receive; tit-for-tat sees a
 * constant offer and so never moves beyond its opening concession.
 */
import {
  type Agent,
  type Outcome,
  type Scenario,
  type Stat,
  type StrategyId,
  createAgent,
  createBayesianModel,
  createFrequencyModel,
  createRng,
  deriveSeed,
  estimateAll,
  pearson,
  runSession,
  stat,
} from "../src/index.ts";

export interface AccuracyPoint {
  readonly t: number;
  readonly running: number;
  readonly frequency: Stat;
  readonly bayesian: Stat;
}

export interface AccuracyOptions {
  readonly seed: number;
  readonly scenarios: readonly Scenario[];
  readonly opponents: readonly StrategyId[];
  readonly rounds: number;
  readonly checkpoints: readonly number[];
}

export function runAccuracyProbe(options: AccuracyOptions): Record<string, AccuracyPoint[]> {
  const out: Record<string, AccuracyPoint[]> = {};
  for (const opponent of options.opponents) {
    const freq: number[][] = options.checkpoints.map(() => []);
    const bayes: number[][] = options.checkpoints.map(() => []);
    options.scenarios.forEach((scenario, s) => {
      const truth = (scenario.utilities[1] as Scenario["utilities"][number]).table;
      const frequency = createFrequencyModel(scenario.domain);
      const bayesian = createBayesianModel(scenario.domain, { rng: createRng(deriveSeed(options.seed, "probe-model", opponent, s)) });
      // The outcome worst for the opponent (the lowest index among ties).
      let worst: Outcome = 0;
      for (let o = 1; o < truth.length; o++) if ((truth[o] as number) < (truth[worst] as number)) worst = o;
      if ((truth[worst] as number) >= (scenario.utilities[1] as Scenario["utilities"][number]).reservation) {
        throw new Error(`probe: scenario ${s} has no outcome below the opponent's reservation value`);
      }
      let next = 0;
      const probe: Agent = {
        name: "probe",
        init(): void {},
        observe(event): void {
          if (event.action.type !== "offer") return;
          frequency.observe(event.action.outcome, event.time);
          bayesian.observe(event.action.outcome, event.time);
          while (next < options.checkpoints.length && event.time >= (options.checkpoints[next] as number) - 1e-12) {
            (freq[next] as number[]).push(pearson(estimateAll(scenario.domain, frequency), truth));
            (bayes[next] as number[]).push(pearson(estimateAll(scenario.domain, bayesian), truth));
            next++;
          }
        },
        act: () => ({ type: "offer", outcome: worst }),
      };
      const result = runSession({
        utilities: scenario.utilities,
        agents: [probe, createAgent(opponent)],
        deadlineRounds: options.rounds,
        seed: deriveSeed(options.seed, "probe", opponent, s),
      });
      if (result.endedBy !== "deadline") throw new Error(`probe: session ${opponent}/${s} ended by ${result.endedBy}, expected the deadline`);
    });
    out[opponent] = options.checkpoints.map((t, i) => ({
      t,
      running: (freq[i] as number[]).length,
      frequency: stat(freq[i] as number[]),
      bayesian: stat(bayes[i] as number[]),
    }));
  }
  return out;
}
