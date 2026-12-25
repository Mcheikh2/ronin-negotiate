/**
 * One bilateral session on a generated domain: a Boulware agent (opens) against a Bayesian
 * learner, with the outcome-space analysis and the measures of the result.
 *
 *   node examples/bilateral.ts [seed]
 *
 * Outside this repository, import from "ronin-negotiate" instead of "../src/index.ts".
 */
import {
  analyzeScenario,
  createAgent,
  describeOutcome,
  generateScenario,
  measureSession,
  runSession,
} from "../src/index.ts";

const seed = process.argv[2] ?? "bilateral-example";
const scenario = generateScenario(seed, { issues: [3, 4], values: [3, 6], opposition: [0.5, 0.5] });
const { domain, utilities } = scenario;
const analysis = analyzeScenario(utilities);

console.log(`domain: ${domain.issues.length} issues, ${domain.size} outcomes (seed "${seed}")`);
for (const issue of domain.issues) console.log(`  ${issue.name}: ${issue.values.join(", ")}`);
console.log(`reservation values: ${analysis.reservations.map((r) => r.toFixed(3)).join(", ")}`);
console.log(`Pareto frontier: ${analysis.frontier.length} outcomes; agreeable outcomes: ${analysis.agreeable}`);
if (analysis.nash) {
  console.log(`Nash bargaining solution: ${describeOutcome(domain, analysis.nash.outcome)} → (${analysis.nash.utilities.map((u) => u.toFixed(3)).join(", ")})`);
}

const agents = [createAgent("boulware"), createAgent("bayesian")];
const result = runSession({ utilities, agents, deadlineRounds: 40, seed });

console.log("\nfirst and last moves (utility to A, utility to B):");
const show = (i: number): void => {
  const e = result.trace[i];
  if (!e) return;
  const u = e.outcome === null ? "" : `(${utilities.map((f) => f.utility(e.outcome as number).toFixed(3)).join(", ")})`;
  console.log(`  turn ${String(e.turn).padStart(3)}  round ${String(e.round).padStart(2)}  ${agents[e.party]?.name.padEnd(17)} ${e.type.padEnd(6)} ${u}`);
};
for (let i = 0; i < Math.min(4, result.trace.length); i++) show(i);
if (result.trace.length > 7) console.log("  …");
for (let i = Math.max(4, result.trace.length - 3); i < result.trace.length; i++) show(i);

const m = measureSession(result, analysis);
console.log(`\nended by: ${result.endedBy}${result.agreement === null ? "" : ` on ${describeOutcome(domain, result.agreement)}`}`);
console.log(`utilities: ${m.utilities.map((u) => u.toFixed(3)).join(", ")}; social welfare ${m.socialWelfare.toFixed(3)}`);
console.log(`Nash product / max: ${m.nashRatio?.toFixed(3) ?? "n/a"}; distance to Pareto: ${m.paretoDistance?.toFixed(4) ?? "n/a"}; round: ${m.round ?? "n/a"}`);
