/**
 * Runs every experiment of docs/RESULTS.md and writes its data, figures and tables.
 *
 *   node experiments/run-all.ts            full run: results/, docs/figures/, docs/RESULTS.md
 *   node experiments/run-all.ts --quick    small run into scratch/quick/ (used by the tests)
 *   node experiments/run-all.ts --out DIR  write under DIR instead
 *
 * Every number comes from seeded runs: the same command gives the same JSON files on the same
 * JavaScript engine. Only results/meta.json (dates, timings, machine) changes between runs.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  BOULWARE_E,
  type AgentSpec,
  type Entrant,
  type ModelKind,
  type Scenario,
  type SessionMetrics,
  type Stat,
  STRATEGIES,
  type StrategyId,
  type TournamentConfig,
  type TournamentResult,
  analyzeScenario,
  createAgentFromSpec,
  deriveSeed,
  measureSession,
  pairMatrix,
  pearson,
  runSession,
  runTournament,
  stat,
  strategyInfo,
  summarizeEntrants,
  tournamentScenario,
} from "../src/index.ts";
import { type ModelRow, type OppositionRow, figAccuracy, figEntrants, figModels, figOpposition } from "./figures.ts";
import { runAccuracyProbe } from "./probe.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const argv = process.argv.slice(2);
const quick = argv.includes("--quick");
const outIndex = argv.indexOf("--out");
if (outIndex >= 0 && !argv[outIndex + 1]) {
  console.error("run-all: --out needs a directory");
  process.exit(2);
}
const outRoot = outIndex >= 0 ? path.resolve(argv[outIndex + 1] as string) : quick ? path.join(root, "scratch", "quick") : root;
const resultsDir = path.join(outRoot, "results");
const figuresDir = path.join(outRoot, "docs", "figures");
const resultsMd = path.join(outRoot, "docs", "RESULTS.md");
fs.mkdirSync(resultsDir, { recursive: true });
fs.mkdirSync(figuresDir, { recursive: true });

const SEED = 20261225;
const P = quick ? { scenarios: 4, multiScenarios: 3, rounds: 40 } : { scenarios: 60, multiScenarios: 40, rounds: 100 };
const SPEC = { issues: [2, 5], values: [2, 7], opposition: [0, 1], reservation: [0, 0.3], maxOutcomes: 10_000 } as const;
const COMMAND = quick ? "node experiments/run-all.ts --quick" : "npm run experiments";

const timings: Record<string, { ms: number; sessions: number }> = {};
const files: Record<string, string> = {};

const f3 = (x: number): string => (Number.isFinite(x) ? x.toFixed(3) : "n/a");
const f4 = (x: number): string => (Number.isFinite(x) ? x.toFixed(4) : "n/a");
const pm = (s: Stat, d = 3): string => (s.n === 0 ? "n/a" : `${s.mean.toFixed(d)} ± ${Number.isFinite(s.ci95) ? s.ci95.toFixed(d) : "n/a"}`);
const pct = (x: number): string => (Number.isFinite(x) ? `${(100 * x).toFixed(1)} %` : "n/a");

function writeJson(name: string, data: unknown): void {
  const text = `${JSON.stringify(data, null, 1)}\n`;
  fs.writeFileSync(path.join(resultsDir, name), text);
  files[name] = createHash("sha256").update(text).digest("hex");
}

function timed<T>(name: string, fn: () => T, sessions: (x: T) => number): T {
  const t0 = performance.now();
  const x = fn();
  timings[name] = { ms: Math.round(performance.now() - t0), sessions: sessions(x) };
  return x;
}

function progress(label: string): (done: number, total: number) => void {
  return (done, total) => {
    if (done === total || done % Math.max(1, Math.floor(total / 4)) === 0) console.log(`  ${label}: ${done}/${total} scenarios`);
  };
}

// ---------------------------------------------------------------- E1: bilateral round robin
console.log(`Ronin Negotiate experiments (${quick ? "quick" : "full"}), seed ${SEED}`);
console.log("E1  bilateral round robin, 7 entrants incl. the oracle reference");
const entrants: Entrant[] = STRATEGIES.map((s) => ({ id: s.id, label: s.label, spec: s.spec }));
const e1Config: TournamentConfig = {
  name: "E1 bilateral round robin",
  seed: deriveSeed(SEED, "E1"),
  scenarios: P.scenarios,
  scenarioSpec: { ...SPEC, parties: 2 },
  deadlineRounds: P.rounds,
  entrants,
};
const e1 = timed("E1", () => runTournament(e1Config, { onScenario: progress("E1") }), (r) => r.sessions.length);
const e1Summary = summarizeEntrants(e1);
const e1Matrix = pairMatrix(e1);
writeJson("e1-tournament.json", { config: e1Config, scenarios: e1.scenarios, summary: e1Summary, matrix: e1Matrix });
{
  const header = "scenario,seat0,seat1,agreement,u0,u1,social_welfare,nash_ratio,pareto_distance,round";
  const rows = e1.sessions.map((s) => {
    const m = s.metrics;
    return [s.scenario, s.seats[0], s.seats[1], m.agreement ? 1 : 0, f4(m.utilities[0] as number), f4(m.utilities[1] as number), f4(m.socialWelfare), m.nashRatio === null ? "" : f4(m.nashRatio), m.paretoDistance === null ? "" : f4(m.paretoDistance), m.round ?? ""].join(",");
  });
  const csv = `${header}\n${rows.join("\n")}\n`;
  fs.writeFileSync(path.join(resultsDir, "e1-sessions.csv"), csv);
  files["e1-sessions.csv"] = createHash("sha256").update(csv).digest("hex");
}

// ---------------------------------------------------------------- E2: what the opponent model adds
console.log("E2  bid selection with a fixed Boulware concession: none, frequency, Bayesian, oracle");
const selections: readonly ModelKind[] = ["none", "frequency", "bayesian", "oracle"];
const widths = quick ? [0.05] : [0.02, 0.05, 0.1];
const opponents: readonly StrategyId[] = ["boulware", "linear", "conceder", "tit-for-tat"];
const scenarios: Scenario[] = Array.from({ length: P.scenarios }, (_, i) => tournamentScenario(e1Config, i));
interface E2Record { scenario: number; width: number; selection: ModelKind; opponent: StrategyId; order: number; learner: number; metrics: SessionMetrics }
const e2Records = timed("E2", () => {
  const records: E2Record[] = [];
  scenarios.forEach((scenario, i) => {
    const analysis = analyzeScenario(scenario.utilities);
    for (const width of widths) {
      for (const selection of selections) {
        const learnerSpec: AgentSpec = { bidding: { kind: "time-dependent", e: BOULWARE_E }, model: selection, bandWidth: width };
        for (const opponent of opponents) {
          for (const order of [0, 1]) {
            const learner = createAgentFromSpec(learnerSpec, `learner(${selection})`, scenario.utilities);
            const other = createAgentFromSpec(strategyInfo(opponent).spec, opponent);
            // Common random numbers: the seed does not depend on the selection, so the opponent's
            // random stream is the same for all four selections and their differences are paired.
            const result = runSession({
              utilities: scenario.utilities,
              agents: order === 0 ? [learner, other] : [other, learner],
              deadlineRounds: P.rounds,
              seed: deriveSeed(SEED, "E2", i, width, opponent, order),
            });
            records.push({ scenario: i, width, selection, opponent, order, learner: order, metrics: measureSession(result, analysis) });
          }
        }
      }
    }
  });
  return records;
}, (r) => r.length);

interface E2Row { width: number; selection: ModelKind; sessions: number; agreementRate: number; learnerUtility: Stat; opponentUtility: Stat; socialWelfare: Stat; nashRatio: Stat; paretoDistance: Stat; round: Stat }
const e2Rows: E2Row[] = [];
interface E2Paired { width: number; selection: ModelKind; pairs: number; nashRatio: Stat; learnerUtility: Stat; opponentUtility: Stat; paretoDistance: Stat }
const e2Paired: E2Paired[] = [];
for (const width of widths) {
  const base = new Map<string, E2Record>();
  for (const r of e2Records) if (r.width === width && r.selection === "none") base.set(`${r.scenario}|${r.opponent}|${r.order}`, r);
  for (const selection of selections) {
    const rs = e2Records.filter((r) => r.width === width && r.selection === selection);
    const agreed = rs.filter((r) => r.metrics.agreement);
    e2Rows.push({
      width,
      selection,
      sessions: rs.length,
      agreementRate: agreed.length / rs.length,
      learnerUtility: stat(rs.map((r) => r.metrics.utilities[r.learner] as number)),
      opponentUtility: stat(rs.map((r) => r.metrics.utilities[1 - r.learner] as number)),
      socialWelfare: stat(rs.map((r) => r.metrics.socialWelfare)),
      nashRatio: stat(rs.map((r) => r.metrics.nashRatio)),
      paretoDistance: stat(agreed.map((r) => r.metrics.paretoDistance)),
      round: stat(agreed.map((r) => r.metrics.round)),
    });
    if (selection === "none") continue;
    const dNash: number[] = [];
    const dLearner: number[] = [];
    const dOpponent: number[] = [];
    const dPareto: number[] = [];
    for (const r of rs) {
      const b = base.get(`${r.scenario}|${r.opponent}|${r.order}`) as E2Record;
      if (r.metrics.nashRatio !== null && b.metrics.nashRatio !== null) dNash.push(r.metrics.nashRatio - b.metrics.nashRatio);
      dLearner.push((r.metrics.utilities[r.learner] as number) - (b.metrics.utilities[b.learner] as number));
      dOpponent.push((r.metrics.utilities[1 - r.learner] as number) - (b.metrics.utilities[1 - b.learner] as number));
      if (r.metrics.paretoDistance !== null && b.metrics.paretoDistance !== null) dPareto.push(r.metrics.paretoDistance - b.metrics.paretoDistance);
    }
    e2Paired.push({ width, selection, pairs: rs.length, nashRatio: stat(dNash), learnerUtility: stat(dLearner), opponentUtility: stat(dOpponent), paretoDistance: stat(dPareto) });
  }
}
writeJson("e2-models.json", { seed: SEED, rounds: P.rounds, scenarios: P.scenarios, widths, opponents, concessionE: BOULWARE_E, rows: e2Rows, pairedAgainstNone: e2Paired });

// ---------------------------------------------------------------- E3: model accuracy over time
console.log("E3  opponent-model accuracy over time (passive probe)");
const checkpoints = Array.from({ length: 20 }, (_, i) => Math.round((i + 1) * 5) / 100);
const e3 = timed("E3", () => runAccuracyProbe({ seed: SEED, scenarios, opponents, rounds: P.rounds, checkpoints }), () => scenarios.length * opponents.length);
writeJson("e3-accuracy.json", { seed: SEED, rounds: P.rounds, scenarios: P.scenarios, checkpoints, byOpponent: e3 });

// ---------------------------------------------------------------- E4: three-party SAOP
console.log("E4  three-party stacked alternating offers, 6 entrants (no oracle)");
const e4Config: TournamentConfig = {
  name: "E4 three-party round robin",
  seed: deriveSeed(SEED, "E4"),
  scenarios: P.multiScenarios,
  scenarioSpec: { ...SPEC, parties: 3 },
  deadlineRounds: P.rounds,
  entrants: entrants.filter((e) => e.id !== "oracle"),
  parties: 3,
};
const e4 = timed("E4", () => runTournament(e4Config, { onScenario: progress("E4") }), (r) => r.sessions.length);
const e4Summary = summarizeEntrants(e4);
const e4Totals = {
  sessions: e4.sessions.length,
  agreementRate: e4.sessions.filter((s) => s.metrics.agreement).length / e4.sessions.length,
  nashRatio: stat(e4.sessions.map((s) => s.metrics.nashRatio)),
  paretoDistance: stat(e4.sessions.filter((s) => s.metrics.agreement).map((s) => s.metrics.paretoDistance)),
  round: stat(e4.sessions.filter((s) => s.metrics.agreement).map((s) => s.metrics.round)),
  scenariosWithoutAgreeableOutcome: e4.scenarios.filter((s) => s.agreeable === 0).length,
};
writeJson("e4-multilateral.json", { config: e4Config, scenarios: e4.scenarios, summary: e4Summary, totals: e4Totals });

// ---------------------------------------------------------------- E5: opposition
console.log("E5  outcomes against opposition (from E1, oracle sessions excluded)");
const realSessions = (r: TournamentResult) => r.sessions.filter((s) => !s.seats.includes("oracle"));
const edges = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 1.5];
const e5Rows = edges.slice(0, -1).map((lo, b) => {
  const hi = edges[b + 1] as number;
  const inBin = e1.scenarios.filter((s) => s.opposition >= lo && s.opposition < hi);
  const ids = new Set(inBin.map((s) => s.index));
  const ss = realSessions(e1).filter((s) => ids.has(s.scenario));
  const agreed = ss.filter((s) => s.metrics.agreement);
  return {
    label: hi > 1 ? `≥ ${lo.toFixed(1)}` : `${lo.toFixed(1)}–${hi.toFixed(1)}`,
    centre: hi > 1 ? lo + 0.05 : (lo + hi) / 2,
    scenarios: ids.size,
    meanOutcomes: inBin.reduce((a, s) => a + s.outcomes, 0) / Math.max(1, inBin.length),
    paretoShare: inBin.reduce((a, s) => a + s.frontier / s.outcomes, 0) / Math.max(1, inBin.length),
    sessions: ss.length,
    agreementRate: ss.length ? agreed.length / ss.length : Number.NaN,
    nashRatio: stat(ss.map((s) => s.metrics.nashRatio)),
    paretoDistance: stat(agreed.map((s) => s.metrics.paretoDistance)),
    round: stat(agreed.map((s) => s.metrics.round)),
  };
}).filter((r) => r.scenarios > 0);
const e1NoZopa = e1.scenarios.filter((s) => s.agreeable === 0).length;
// Over the scenarios: is opposition driven by the conflict parameter or by the size of the domain?
const e5Correlations = {
  oppositionRho: pearson(e1.scenarios.map((s) => s.opposition), e1.scenarios.map((s) => s.rho)),
  oppositionLogOutcomes: pearson(e1.scenarios.map((s) => s.opposition), e1.scenarios.map((s) => Math.log(s.outcomes))),
};
writeJson("e5-opposition.json", {
  source: "e1-tournament.json, sessions with the oracle excluded",
  rows: e5Rows,
  scenariosWithoutAgreeableOutcome: e1NoZopa,
  correlations: e5Correlations,
});

// ---------------------------------------------------------------- Figures
const fig1 = "Figure 1. Mean utility of each strategy and of its opponents, two-party round robin (E1).";
fs.writeFileSync(path.join(figuresDir, "fig1-strategies.svg"), figEntrants(e1Summary, fig1));
const selectionLabel: Record<ModelKind, string> = { none: "random (no model)", frequency: "frequency model", bayesian: "Bayesian model", oracle: "oracle (reference)" };
const modelRows: ModelRow[] = e2Rows.filter((r) => r.width === 0.05).map((r) => ({ selection: r.selection, label: selectionLabel[r.selection], nashRatio: r.nashRatio, paretoDistance: r.paretoDistance }));
const fig2 = "Figure 2. Same Boulware concession, different choice of offer inside the band (E2, band 0.05).";
fs.writeFileSync(path.join(figuresDir, "fig2-models.svg"), figModels(modelRows, fig2));
const labels = Object.fromEntries(opponents.map((o) => [o, strategyInfo(o).label]));
const fig3 = "Figure 3. Correlation of the models' estimates with the opponent's real utility over time (E3).";
fs.writeFileSync(path.join(figuresDir, "fig3-accuracy.svg"), figAccuracy(e3, labels, fig3));
const fig4 = "Figure 4. Agreement rate, Nash ratio and round of agreement against the domain's opposition (E5).";
fs.writeFileSync(path.join(figuresDir, "fig4-opposition.svg"), figOpposition(e5Rows as OppositionRow[], fig4));

// ---------------------------------------------------------------- Meta and RESULTS.md
const cpus = os.cpus();
const meta = {
  date: new Date().toISOString(),
  command: COMMAND,
  quick,
  seed: SEED,
  node: process.version,
  platform: `${os.platform()} ${os.release()} ${os.arch()}`,
  cpu: cpus[0]?.model.trim() ?? "unknown",
  logicalCpus: cpus.length,
  totalMemoryGB: Math.round(os.totalmem() / 2 ** 30),
  timings,
  sha256: files,
};
fs.writeFileSync(path.join(resultsDir, "meta.json"), `${JSON.stringify(meta, null, 1)}\n`);

const blocks: Record<string, string> = {};
blocks.meta = [
  `Generated by \`${COMMAND}\` on ${meta.date.slice(0, 10)} (${meta.platform}, ${meta.cpu}, ${meta.logicalCpus} logical CPUs,`,
  `${meta.totalMemoryGB} GB, Node ${meta.node}). Master seed ${SEED}. Deadline ${P.rounds} rounds. Scenario generator: ${JSON.stringify(SPEC)}.`,
  "",
  "| Experiment | Sessions | Wall time | Sessions per second |",
  "|---|---:|---:|---:|",
  ...Object.entries(timings).map(([k, v]) => `| ${k} | ${v.sessions} | ${(v.ms / 1000).toFixed(2)} s | ${v.ms > 0 ? Math.round(v.sessions / (v.ms / 1000)) : "n/a"} |`),
  "",
  "Wall time was measured with `performance.now()` around each experiment in one process, while other",
  "programs were running on the same machine; treat it as an order of magnitude. E3 counts probe sessions.",
].join("\n");

blocks["e1-table"] = [
  "| Strategy | Sessions | Agreement | Own utility | Opponents' utility | Social welfare | Nash ratio | Distance to Pareto | Round |",
  "|---|---:|---:|---:|---:|---:|---:|---:|---:|",
  ...e1Summary.map((s) => `| ${s.id === "oracle" ? "*Oracle (reference)*" : s.label} | ${s.sessions} | ${pct(s.agreementRate)} | ${pm(s.ownUtility)} | ${pm(s.othersUtility)} | ${pm(s.socialWelfare)} | ${pm(s.nashRatio)} | ${pm(s.paretoDistance, 4)} | ${pm(s.round, 1)} |`),
].join("\n");

blocks["e1-matrix"] = [
  `| Row's utility against → | ${entrants.map((e) => e.label).join(" | ")} |`,
  `|---|${entrants.map(() => "---:").join("|")}|`,
  ...entrants.map((row) => `| ${row.label} | ${entrants.map((col) => {
    const c = e1Matrix.find((x) => x.row === row.id && x.column === col.id);
    return c ? `${f3(c.rowUtility)}${c.agreementRate < 1 ? ` (${pct(c.agreementRate)})` : ""}` : "";
  }).join(" | ")} |`),
].join("\n");

blocks["e2-table"] = [
  "| Band | Offer chosen by | Sessions | Agreement | Learner's utility | Opponent's utility | Social welfare | Nash ratio | Distance to Pareto | Round |",
  "|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|",
  ...e2Rows.map((r) => `| ${r.width} | ${r.selection === "oracle" ? "*oracle (reference)*" : r.selection === "none" ? "random (no model)" : `${r.selection} model`} | ${r.sessions} | ${pct(r.agreementRate)} | ${pm(r.learnerUtility)} | ${pm(r.opponentUtility)} | ${pm(r.socialWelfare)} | ${pm(r.nashRatio)} | ${pm(r.paretoDistance, 4)} | ${pm(r.round, 1)} |`),
].join("\n");

blocks["e2-paired"] = [
  "| Band | Model | Pairs | Δ Nash ratio | Δ learner's utility | Δ opponent's utility | Δ distance to Pareto (both agreed) |",
  "|---:|---|---:|---:|---:|---:|---:|",
  ...e2Paired.map((r) => `| ${r.width} | ${r.selection === "oracle" ? "*oracle*" : r.selection} | ${r.pairs} | ${pm(r.nashRatio)} | ${pm(r.learnerUtility)} | ${pm(r.opponentUtility)} | ${pm(r.paretoDistance, 4)} (n = ${r.paretoDistance.n}) |`),
].join("\n");

const showAt = [0.25, 0.5, 0.75, 1];
blocks["e3-table"] = [
  `| Opponent | Model | ${showAt.map((t) => `r at t = ${t}`).join(" | ")} |`,
  `|---|---|${showAt.map(() => "---:").join("|")}|`,
  ...opponents.flatMap((o) => (["frequency", "bayesian"] as const).map((m) => `| ${strategyInfo(o).label} | ${m} | ${showAt.map((t) => {
    const p = (e3[o] as ReturnType<typeof runAccuracyProbe>[string]).find((x) => Math.abs(x.t - t) < 1e-9);
    return p ? `${pm(p[m])} (n = ${p.running})` : "n/a";
  }).join(" | ")} |`)),
].join("\n");

blocks["e4-table"] = [
  `${e4Totals.sessions} sessions on ${P.multiScenarios} scenarios (${e4Totals.scenariosWithoutAgreeableOutcome} without any outcome that all three prefer to no agreement). Agreement rate ${pct(e4Totals.agreementRate)}; Nash ratio ${pm(e4Totals.nashRatio)}; distance to the three-dimensional Pareto frontier ${pm(e4Totals.paretoDistance, 4)}; round ${pm(e4Totals.round, 1)}.`,
  "",
  "| Strategy | Sessions | Agreement | Own utility | Others' utility | Nash ratio | Distance to Pareto | Round |",
  "|---|---:|---:|---:|---:|---:|---:|---:|",
  ...e4Summary.map((s) => `| ${s.label} | ${s.sessions} | ${pct(s.agreementRate)} | ${pm(s.ownUtility)} | ${pm(s.othersUtility)} | ${pm(s.nashRatio)} | ${pm(s.paretoDistance, 4)} | ${pm(s.round, 1)} |`),
].join("\n");

blocks["e5-table"] = [
  `Scenarios of E1 by opposition (sessions with the oracle excluded). ${e1NoZopa} of ${P.scenarios} scenarios ${e1NoZopa === 1 ? "has" : "have"} no outcome that both parties prefer to no agreement. Over the ${P.scenarios} scenarios, Pearson r between opposition and the conflict parameter ρ is ${e5Correlations.oppositionRho.toFixed(2)}, and between opposition and the logarithm of the number of outcomes ${e5Correlations.oppositionLogOutcomes.toFixed(2)}.`,
  "",
  "| Opposition | Scenarios | Mean outcomes | Pareto-optimal share | Sessions | Agreement | Nash ratio | Distance to Pareto | Round |",
  "|---|---:|---:|---:|---:|---:|---:|---:|---:|",
  ...e5Rows.map((r) => `| ${r.label} | ${r.scenarios} | ${r.meanOutcomes.toFixed(0)} | ${pct(r.paretoShare)} | ${r.sessions} | ${pct(r.agreementRate)} | ${pm(r.nashRatio)} | ${pm(r.paretoDistance, 4)} | ${pm(r.round, 1)} |`),
].join("\n");

blocks.digests = [
  "| File | SHA-256 |",
  "|---|---|",
  ...Object.entries(files).map(([k, v]) => `| results/${k} | \`${v}\` |`),
].join("\n");

const template = fs.existsSync(resultsMd) ? fs.readFileSync(resultsMd, "utf8") : fs.readFileSync(path.join(root, "docs", "RESULTS.md"), "utf8");
let md = template;
for (const [name, body] of Object.entries(blocks)) {
  const re = new RegExp(`(<!-- BEGIN generated:${name} -->)[\\s\\S]*?(<!-- END generated:${name} -->)`);
  if (!re.test(md)) {
    console.error(`run-all: docs/RESULTS.md has no block "${name}"`);
    process.exit(1);
  }
  md = md.replace(re, (_m, a: string, b: string) => `${a}\n${body}\n${b}`);
}
fs.writeFileSync(resultsMd, md);

// ---------------------------------------------------------------- Console summary
console.log("");
console.log("E1 per strategy (mean over sessions; agreement rate, own and opponents' utility, Nash ratio)");
for (const s of e1Summary) {
  console.log(`  ${s.label.padEnd(20)} ${pct(s.agreementRate).padStart(8)}  own ${f3(s.ownUtility.mean)}  opp ${f3(s.othersUtility.mean)}  nash ${f3(s.nashRatio.mean)}  pareto ${f4(s.paretoDistance.mean)}`);
}
console.log("E2 band 0.05 (learner with Boulware concession; Nash ratio, distance to Pareto)");
for (const r of e2Rows.filter((x) => x.width === 0.05)) {
  console.log(`  ${r.selection.padEnd(10)} nash ${f3(r.nashRatio.mean)}  pareto ${f4(r.paretoDistance.mean)}  learner ${f3(r.learnerUtility.mean)}  opponent ${f3(r.opponentUtility.mean)}`);
}
console.log(`E4 three parties: agreement ${pct(e4Totals.agreementRate)}, Nash ratio ${f3(e4Totals.nashRatio.mean)}`);
console.log("");
for (const [k, v] of Object.entries(timings)) console.log(`  ${k}: ${v.sessions} sessions in ${(v.ms / 1000).toFixed(2)} s`);
console.log(`Wrote ${path.relative(root, resultsDir) || "."}, ${path.relative(root, figuresDir)} and ${path.relative(root, resultsMd)}`);
