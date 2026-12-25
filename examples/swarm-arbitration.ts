/**
 * Arbitrating shared resources between three agents of a swarm by negotiation instead of a fixed
 * fair-share rule. Three invented agents split six worker slots, a token budget (in twelfths) and
 * the order of a GPU window. Each values the resources differently, so trades can leave every
 * agent better off than the fair-share fallback it gets when the deadline passes.
 *
 * The resources, weights and agent roles are made up for the illustration; nothing here talks to
 * Ronin Swarm. See docs/SWARM.md for the design this example supports.
 *
 *   node examples/swarm-arbitration.ts
 *
 * Outside this repository, import from "ronin-negotiate" instead of "../src/index.ts".
 */
import {
  type Outcome,
  type StrategyId,
  analyzeScenario,
  createAgent,
  createDomain,
  createUtility,
  deriveSeed,
  describeOutcome,
  measureSession,
  runSession,
  stat,
} from "../src/index.ts";

const NAMES = ["indexer", "planner", "tester"] as const;
const WORKERS = 6;
const TOKENS = 12;

/** Every way to split `units` among three agents. */
const splits = (units: number): number[][] => {
  const out: number[][] = [];
  for (let a = units; a >= 0; a--) for (let b = units - a; b >= 0; b--) out.push([a, b, units - a - b]);
  return out;
};
const workerSplits = splits(WORKERS);
const tokenSplits = splits(TOKENS);
const orders = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];

const domain = createDomain("swarm-resources", [
  { name: "workers", values: workerSplits.map((s) => s.join("/")) },
  { name: "tokens", values: tokenSplits.map((s) => s.join("/")) },
  { name: "gpu", values: orders.map((o) => o.map((p) => (NAMES[p] as string)[0]?.toUpperCase()).join(">")) },
]);

// What each agent cares about: [workers, tokens, gpu order]. Shares have diminishing returns
// (square root of the share); in the GPU window first is worth 1, second 0.5, third 0.
const WEIGHTS = [
  [0.6, 0.1, 0.3], // indexer: needs parallel workers
  [0.1, 0.75, 0.15], // planner: needs tokens
  [0.3, 0.1, 0.6], // tester: needs the GPU early
];
const POSITION = [1, 0.5, 0];

// Without agreement the scheduler falls back to fair shares (2/2/2 workers, 4/4/4 tokens) and a
// random GPU order (expected position value 0.5). That fallback is each agent's reservation value.
const fairShare = Math.sqrt(1 / 3);
const utilities = NAMES.map((_, p) => {
  const [ww, wt, wg] = WEIGHTS[p] as [number, number, number];
  return createUtility(domain, {
    weights: [ww, wt, wg],
    evaluations: [
      workerSplits.map((s) => Math.sqrt((s[p] as number) / WORKERS)),
      tokenSplits.map((s) => Math.sqrt((s[p] as number) / TOKENS)),
      orders.map((o) => POSITION[o.indexOf(p)] as number),
    ],
    reservation: ww * fairShare + wt * fairShare + wg * 0.5,
  });
});
const analysis = analyzeScenario(utilities);
const fmt = (xs: readonly number[]): string => xs.map((x) => x.toFixed(3)).join(", ");
const describe = (o: Outcome): string => describeOutcome(domain, o);

console.log(`outcomes: ${domain.size} (${workerSplits.length} worker splits × ${tokenSplits.length} token splits × ${orders.length} GPU orders)`);
console.log(`fair-share fallback (reservation values), ${NAMES.join(" / ")}: ${fmt(analysis.reservations)}`);
console.log(`outcomes every agent prefers to the fallback: ${analysis.agreeable}; Pareto-optimal outcomes: ${analysis.frontier.length}`);
if (analysis.nash) {
  console.log(`Nash bargaining solution (needs every private utility, which no arbiter has): ${describe(analysis.nash.outcome)} → ${fmt(analysis.nash.utilities)}`);
}

const lineup: StrategyId[] = ["bayesian", "frequency", "boulware"];
const play = (seed: string) => {
  const agents = lineup.map((id) => createAgent(id));
  const result = runSession({ utilities, agents, deadlineRounds: 60, seed });
  if (result.error) throw new Error(`session failed: ${result.error.message}`);
  return { result, metrics: measureSession(result, analysis) };
};

const first = play("swarm-example");
console.log(`\none session, seed "swarm-example", agents ${NAMES.map((n, i) => `${n}=${lineup[i]}`).join(", ")}, 60 rounds:`);
console.log(`  ended by ${first.result.endedBy}${first.result.agreement === null ? "" : ` in round ${first.result.agreementRound}: ${describe(first.result.agreement)}`}`);
console.log(`  utilities ${fmt(first.metrics.utilities)}; gain over the fallback ${fmt(first.metrics.utilities.map((u, i) => u - (analysis.reservations[i] as number)))}`);
console.log(`  Nash product / max ${first.metrics.nashRatio?.toFixed(3) ?? "n/a"}; distance to Pareto ${first.metrics.paretoDistance?.toFixed(4) ?? "n/a"}`);

const runs = Array.from({ length: 20 }, (_, i) => play(String(deriveSeed("swarm-example", i))));
const agreed = runs.filter((r) => r.metrics.agreement);
const worstGain = runs.map((r) => Math.min(...r.metrics.utilities.map((u, i) => u - (analysis.reservations[i] as number))));
const nash = stat(runs.map((r) => r.metrics.nashRatio));
const rounds = stat(agreed.map((r) => r.metrics.round));
console.log(`\n20 sessions with derived seeds, same agents and domain:`);
console.log(`  agreements ${agreed.length} of ${runs.length}; mean round ${rounds.mean.toFixed(1)}`);
console.log(`  smallest gain of any agent over its fallback, per session: min ${Math.min(...worstGain).toFixed(3)}, max ${Math.max(...worstGain).toFixed(3)}`);
console.log(`  Nash product / max: mean ${nash.mean.toFixed(3)} ± ${nash.ci95.toFixed(3)}`);
