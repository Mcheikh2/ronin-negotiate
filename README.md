# Ronin Negotiate

Multi-agent negotiation simulations without language models: agents with private preferences
exchange offers over multi-issue domains under the alternating offers protocol, and every result is
measured against the exact Pareto frontier and Nash bargaining solution of the domain.

![The demo: a Bayesian learner (ochre) and a Conceder (slate) negotiate; grey dots are all possible agreements](docs/screenshots/01-demo-session.png)

Ronin Negotiate (experiment E04 of RONIN Labs) is a small TypeScript library, a set of re-runnable
experiments and a browser demo. It implements:

- **Domains and preferences**: multi-issue domains, private linear additive utility functions with
  reservation values and discount factors, and a seeded generator of scenarios with a tunable
  conflict between the parties.
- **The protocol**: stacked alternating offers (SAOP) for two or more parties with a deadline, which
  for two parties is Rubinstein's alternating offers; a test checks it against Rubinstein's
  closed-form equilibrium.
- **Agents**: time-dependent Boulware, Linear and Conceder tactics, absolute tit-for-tat, and
  learners that combine Boulware's concession with a frequency or a Bayesian opponent model, all
  built from bidding, opponent-model and acceptance parts. An oracle that knows its opponent's
  utility serves as a reference.
- **Measures**: agreement rate, realised utilities, social welfare, Nash product ratio, distance to
  the Pareto frontier and to the Nash point, round of agreement, opponent-model accuracy.
- **Tournaments** over generated domains, deterministic from one seed: the same configuration
  gives the same JSON, byte for byte.

## Why

Automated negotiation has mature research platforms in Python (NegMAS) and Java (GENIUS,
GeniusWeb), but the research for this project found no maintained JavaScript or TypeScript library
for classic multi-issue negotiation, and none of the platforms runs in a browser page. Negotiation
demos built on language models are not reproducible bit for bit and pay for a model call per turn.
This project is a dependency-free TypeScript take on the classic, model-free agents, with
determinism as a contract and every number traced to a command.

## Who it is for

- Students and teachers of bargaining theory and multi-agent systems who want to see offers move
  through outcome space and replay a session move by move.
- Researchers and engineers who want a small, deterministic negotiation simulator in TypeScript to
  test an idea before reaching for a full platform.
- Projects such as [Ronin Swarm](docs/SWARM.md) that need agents to split shared resources.

It is not a negotiation platform with hundreds of agents and domains (use NegMAS or GENIUS), and it
is not a sandbox for untrusted agent code.

## Screenshots

Every picture is a capture of the running demo or of a real command; how each was made is in
[docs/screenshots/README.md](docs/screenshots/README.md).

| | |
|---|---|
| ![A session replayed to move 40 of 62](docs/screenshots/02-demo-mid-replay.png) | ![Boulware against tit-for-tat on a high-conflict domain](docs/screenshots/04-demo-boulware-vs-tit-for-tat.png) |
| Replay at move 40: the ring marks the last move, the table waits for the end. | Boulware (ochre) against tit-for-tat (slate) at conflict ρ = 0.85: the frontier is long and the offers hug it. |
| ![Concession over the rounds and the learner's beliefs](docs/screenshots/03-demo-dynamics.png) | ![Measured results in the demo](docs/screenshots/05-measured-results.png) |
| Figure 2: every offer valued by each side. Figure 3: what the Bayesian learner believes about its opponent after 20 offers (r = 0.837). | The measured figures of `npm run experiments`, shown in the demo. |

![npm run experiments, captured as it ran](docs/screenshots/06-experiments-run.png)

## Measured results

From `npm run experiments` (seed 20261225, 60 two-party and 40 three-party generated domains,
11,180 sessions; the recorded run took 25.8 s of wall time on a Ryzen 9 7900X that was busy with
other work, Node 24.21, and two re-runs in the review took 14.5 s and 15.3 s with byte-identical
data). The full tables, the method and the threats to validity are in
[docs/RESULTS.md](docs/RESULTS.md).

![Mean utility of each strategy against its opponents' mean utility](docs/figures/fig1-strategies.svg)

- **Concession timing decides who gets what.** Boulware keeps 0.756 and leaves its opponents
  0.645; Conceder keeps 0.580 and leaves 0.832. Tit-for-tat is the only strategy that ends even
  (0.688 / 0.688) and agrees least often (95.1 %).
- **Opponent models make agreements more efficient, and the gain goes mostly to the opponent.**
  In paired comparisons the frequency and Bayesian models cut the distance to the Pareto frontier
  by 0.005 to 0.008 and raise the opponent's utility by about 0.01; the learner's own rises by
  0.003 at most (at the narrowest band) and falls by up to 0.007 at the widest.
- **Model accuracy depends on the opponent behaving as the model assumes.** Against a fast
  conceder, the frequency model's estimate ends negatively correlated with the truth
  (r = −0.21 ± 0.14).
- **Three parties are harder**: 95.6 % agreement and a Nash ratio of 0.707 ± 0.011.

## Install

Requirements: Node.js 24 (tested with 24.21.0), npm, and about 40 MB of disk for the development
dependencies (39 MB measured on Windows). No other runtime, no account, no network service.

```sh
git clone <this repository> ronin-negotiate
cd ronin-negotiate
npm install
```

## Launch the demo

```sh
npm start            # builds dist/ and serves the demo
# or, after a build:
npm run demo         # serves dist/site
```

Then open **http://127.0.0.1:47390/**. The server binds to 127.0.0.1 only; stop it with Ctrl+C.
The page runs the whole library in the browser: choose two strategies and a domain, press
**Negotiate**, then step through the moves with ‹ and ›, the slider or the arrow keys (space plays).
The settings live in the address bar, so a view can be linked, for example
`http://127.0.0.1:47390/#seed=3&issues=4&values=6&rho=0.85&rounds=80&a=boulware&b=tit-for-tat`.

## Run the tests and the experiments

```sh
npm test               # 62 tests: library, protocol, agents, tournaments, server, experiments, examples
npm run typecheck      # tsc over src, demo, scripts, tests, experiments and examples
npm run experiments    # every experiment: results/*.json, docs/figures/*.svg, tables in docs/RESULTS.md
npm run experiments:quick   # a small run into scratch/quick, about a second
```

The last test run is saved in [tests/last-run.txt](tests/last-run.txt).

The demo's controls (replay, Play, keyboard, Next seed, address-bar values, the largest settings and
narrow screens) are checked in a browser by `node tests/browser/demo-controls.mjs` while the demo
runs. It is not part of `npm test`: it needs Google Chrome and `playwright-core`, which is not a
dependency (`npm install --no-save playwright-core`, or set `PLAYWRIGHT_CORE` to its `index.mjs`).
Its last output is in [tests/browser/last-run.txt](tests/browser/last-run.txt).

## Use the library

Inside this repository the examples import `../src/index.ts`; a project that installs the package
imports `ronin-negotiate`.

```ts
import { analyzeScenario, createAgent, generateScenario, measureSession, runSession } from "ronin-negotiate";

const scenario = generateScenario("my-seed", { issues: [3, 4], values: [3, 6], opposition: [0.5, 0.5] });
const analysis = analyzeScenario(scenario.utilities);          // Pareto frontier, Nash point, welfare
const result = runSession({
  utilities: scenario.utilities,                                  // one private utility per party
  agents: [createAgent("boulware"), createAgent("bayesian")],
  deadlineRounds: 40,
  seed: "my-seed",
});
const metrics = measureSession(result, analysis);
console.log(result.endedBy, metrics.utilities, metrics.nashRatio, metrics.paretoDistance);
```

Runnable examples, each a few dozen lines:

| Command | What it shows |
|---|---|
| `node examples/bilateral.ts` | One session with the outcome-space analysis and the first and last moves. |
| `node examples/tournament.ts` | A small round robin and its per-strategy table. |
| `node examples/swarm-arbitration.ts` | Three agents splitting worker slots, a token budget and a GPU window ([docs/SWARM.md](docs/SWARM.md)). |

![node examples/swarm-arbitration.ts, captured as it ran](docs/screenshots/08-swarm-example.png)

The main entry points:

| Function | Purpose |
|---|---|
| `createDomain(name, issues)`, `createUtility(domain, profile)` | Build a domain and an additive utility function by hand. |
| `generateScenario(seed, spec)` | A random domain with one utility function per party. |
| `analyzeScenario(utilities)` | Exact Pareto frontier, Nash bargaining solution, maximum welfare, opposition. |
| `createAgent(id)` | One of `boulware`, `linear`, `conceder`, `tit-for-tat`, `frequency`, `bayesian`, `oracle`. |
| `createBoaAgent(options)`, `timeDependent`, `titForTat` | Assemble an agent from its parts. |
| `runSession(options)` | Play one SAOP session; returns the trace, the agreement and realised utilities. |
| `measureSession(result, analysis)` | The measures of one session. |
| `runTournament(config)`, `summarizeEntrants`, `pairMatrix` | Seeded tournaments and their summaries. |
| `createRng(seed)`, `deriveSeed(seed, ...path)` | The seeded random streams everything uses. |

How it all fits together: [ARCHITECTURE.md](ARCHITECTURE.md). How it works, with the formulas:
[docs/EXPLANATION.md](docs/EXPLANATION.md). Why it is built this way:
[docs/DECISIONS.md](docs/DECISIONS.md).

## Configuration

| Where | Option | Default |
|---|---|---|
| Demo server | `--port N` (1024–65535), `--root DIR` | 47390, `dist/site` |
| Demo page (address bar) | `seed` (0–999999), `issues` (2–6), `values` (2–7), `rho` (0–1), `rounds` (5–400), `a`, `b` (strategy ids), `turn` | 7, 4, 6, 0.5, 60, `bayesian`, `conceder`, last move |
| Experiments | `--quick` (small run into `scratch/quick`), `--out DIR` | full run into the repository |
| Library | `ScenarioSpec`, `BoaOptions`, `TournamentConfig`, `BayesianModelOptions`, `FrequencyModelOptions` | documented in the type definitions |

The package also installs the demo server as a command, `ronin-negotiate-demo [--port N]`, which
serves the demo built into the package.

## Supported platforms and requirements

| | |
|---|---|
| Tested | Windows 11 Pro (10.0.26300), Node.js 24.21.0, demo in Google Chrome (headless, through the capture tool and `tests/browser/demo-controls.mjs`) |
| Expected to work, not tested | Linux and macOS with Node.js 24; current Firefox and Safari |
| Requirements | Node.js 24 or newer (the sources use Node's built-in TypeScript type stripping); a browser with canvas and ES2023 for the demo |
| Resources | The experiments run in one thread; the recorded full run took 25.8 s on a busy Ryzen 9 7900X. The demo keeps domains under 20,000 outcomes; at its largest settings a session is computed and drawn in about 0.2 s in Chrome on that machine |

## Known limitations

- **Generated domains only.** No ANAC or real-world domain has been run; results hold for the
  generator described in RESULTS.md.
- **Own implementations, not checked against reference ones.** Strategies and models were written
  from the papers' descriptions. The Bayesian model's hypothesis families and constants are this
  project's choices; Hindriks and Tykhonov's paper could not be fetched during research.
- **Additive utilities only.** No interaction between issues, no constraints on outcomes.
- **Exact analysis needs enumeration.** Domains are limited to 100,000 outcomes by default.
- **Optimistic intervals.** The ± values treat sessions as independent, which those on one scenario
  are not; small samples in E5's high-opposition bins.
- **Determinism is per engine.** Results are byte-identical on Node 24.21; another JavaScript engine
  may round `Math.pow` or `Math.exp` differently and change individual sessions (not tested).
- **Discounting is respected, not exploited.** With a discount factor below 1 the agents never
  agree below their reservation value after discounting (since 0.1.1), but their concession curves
  ignore the discount, so in discounted domains they mostly walk away (108 of 120 sessions at
  δ = 0.98 in the agents' tests). The experiments use no discounting.
- **Agents are trusted code.** The protocol catches exceptions and invalid actions, but it is a
  simulator, not a sandbox.
- **The demo is two-party only**; three-party sessions run in the library and the experiments.
- **Only Windows 11 was tested**, and the CI workflow in `.github/workflows/ci.yml` has never run.

## Future research

- Run the agents on ANAC domains (GENIUS XML or GeniusWeb JSON import) and compare with NegMAS's
  implementations of the same strategies.
- Opponent models for structured issues (shares of a resource), where the Bayesian model's
  value rankings are far too many to sample.
- Models that also time concessions, and acceptance strategies other than AC_next, measured with
  the same paired design as E2.
- Clustered confidence intervals per scenario and larger tournaments.
- Non-additive preferences and constrained outcome spaces, then the Swarm arbitration of
  [docs/SWARM.md](docs/SWARM.md) on real workloads.
- Mechanisms that make truthful reporting a dominant strategy, as an alternative to negotiation
  when a central arbiter is acceptable.

## References

Links marked † were not opened during this project's research; the others were.

1. Rubinstein, A. (1982). *Perfect equilibrium in a bargaining model.* Econometrica 50(1), 97–109.
   https://doi.org/10.2307/1912531 †
2. Nash, J. F. (1950). *The bargaining problem.* Econometrica 18(2), 155–162.
   https://doi.org/10.2307/1907266 †
3. Faratin, P., Sierra, C. and Jennings, N. R. (1998). *Negotiation decision functions for
   autonomous agents.* Robotics and Autonomous Systems 24(3–4), 159–182.
   https://doi.org/10.1016/S0921-8890(98)00029-3 †
4. Hindriks, K. and Tykhonov, D. (2008). *Opponent modelling in automated multi-issue negotiation
   using Bayesian learning.* AAMAS 2008, 331–338.
   https://repository.tudelft.nl/record/uuid:4c5abf89-e8f8-4cde-a03d-84aec02036f9
5. Baarslag, T., Hindriks, K., Hendrikx, M., Dirkzwager, A. and Jonker, C. (2014). *Decoupling
   negotiating agents to explore the space of negotiation strategies.* In Novel Insights in
   Agent-based Complex Automated Negotiation, Springer. https://doi.org/10.1007/978-4-431-54758-7_4 †
6. Baarslag, T., Hindriks, K. and Jonker, C. (2014). *Effective acceptance conditions in automated
   negotiation.* Decision Support Systems 60, 68–77. https://doi.org/10.1016/j.dss.2013.05.021 †
7. Baarslag, T., Hendrikx, M., Hindriks, K. and Jonker, C. (2012). *Measuring the performance of
   online opponent models in automated bilateral negotiation.* AI 2012, LNCS 7691, 1–14.
   https://link.springer.com/chapter/10.1007/978-3-642-35101-3_1
8. Baarslag, T., Hendrikx, M., Hindriks, K. and Jonker, C. (2016). *Learning about the opponent in
   automated bilateral negotiation: a comprehensive survey of opponent modeling techniques.*
   Autonomous Agents and Multi-Agent Systems. https://doi.org/10.1007/s10458-015-9309-1
9. Aydoğan, R., Festen, D., Hindriks, K. and Jonker, C. (2017). *Alternating offers protocols for
   multilateral negotiation.* In Modern Approaches to Agent-based Complex Automated Negotiation,
   Studies in Computational Intelligence 674, 153–167.
   https://doi.org/10.1007/978-3-319-51563-2_10

Related software: NegMAS (https://github.com/yasserfarouk/negmas), GENIUS
(https://ii.tudelft.nl/genius/).

## Contributing

Issues and pull requests are welcome; see [CONTRIBUTING.md](CONTRIBUTING.md), the
[code of conduct](CODE_OF_CONDUCT.md) and, for security reports, [SECURITY.md](SECURITY.md).
Planned work is in [ROADMAP.md](ROADMAP.md), changes in [CHANGELOG.md](CHANGELOG.md).

## License

Apache License 2.0, see [LICENSE](LICENSE) and [NOTICE](NOTICE). The demo bundles the STIX Two
Text typeface under the SIL Open Font License 1.1; see
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
