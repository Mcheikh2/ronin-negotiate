/**
 * A small round-robin tournament: three strategies on six generated two-party domains, every
 * ordered pairing (self-play included), 40 rounds each. The result is a pure function of the
 * configuration: the same seed prints the same table.
 *
 *   node examples/tournament.ts [seed]
 *
 * Outside this repository, import from "ronin-negotiate" instead of "../src/index.ts".
 */
import { type Entrant, STRATEGIES, runTournament, summarizeEntrants } from "../src/index.ts";

const seed = process.argv[2] ?? "tournament-example";
const ids = new Set(["boulware", "conceder", "frequency"]);
const entrants: Entrant[] = STRATEGIES.filter((s) => ids.has(s.id)).map(({ id, label, spec }) => ({ id, label, spec }));

const result = runTournament({
  name: "example",
  seed,
  scenarios: 6,
  scenarioSpec: { issues: [2, 4], values: [2, 6] },
  deadlineRounds: 40,
  entrants,
});

console.log(`${result.sessions.length} sessions over ${result.scenarios.length} scenarios (seed "${seed}")\n`);
console.log("strategy            sessions  agreed   own utility      opponents' utility  Nash ratio");
for (const s of summarizeEntrants(result)) {
  const ci = (x: { mean: number; ci95: number }): string => `${x.mean.toFixed(3)} ± ${x.ci95.toFixed(3)}`;
  console.log(
    `${s.label.padEnd(20)}${String(s.sessions).padStart(8)}  ${(100 * s.agreementRate).toFixed(1).padStart(5)} %  ${ci(s.ownUtility).padEnd(17)}${ci(s.othersUtility).padEnd(20)}${s.nashRatio.mean.toFixed(3)}`,
  );
}
console.log("\n± is a normal-approximation 95 % interval (1.96 standard errors); six scenarios are far too few for conclusions.");
