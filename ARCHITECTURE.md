# Architecture

Ronin Negotiate has three layers that depend only downwards:

1. **The library** (`src/`): domains, utility functions, the negotiation protocol, agents, opponent
   models, analysis, measures and tournaments. Plain TypeScript with no runtime dependency and no
   I/O: every function is a pure function of its inputs and a seed.
2. **The experiments** (`experiments/`): one script that runs every experiment of
   [docs/RESULTS.md](docs/RESULTS.md) through the library and writes data, figures and tables.
3. **The demo** (`demo/`, `scripts/`): a static browser page that runs the library in the page,
   and a small static file server bound to 127.0.0.1.

```mermaid
flowchart TB
  subgraph lib["src/ (library, no I/O)"]
    rng["rng.ts<br/>seeded sfc32 streams"]
    domain["domain.ts<br/>issues, outcomes"]
    utility["utility.ts<br/>additive utilities"]
    generate["generate.ts<br/>random scenarios"]
    analysis["analysis.ts<br/>Pareto, Nash, welfare"]
    protocol["protocol.ts<br/>SAOP sessions"]
    agents["agents/<br/>bidding + BOA agent"]
    models["models/<br/>frequency, Bayesian, oracle"]
    strategies["strategies.ts<br/>named strategies"]
    metrics["metrics.ts<br/>session measures"]
    tournament["tournament.ts<br/>seated round robins"]
  end
  experiments["experiments/run-all.ts"] --> tournament
  experiments --> protocol
  demo["demo/app.ts (browser)"] --> protocol
  demo --> analysis
  serve["scripts/serve.ts<br/>127.0.0.1 only"] -. serves .-> site["dist/site"]
  domain --> utility --> generate
  utility --> analysis
  protocol --> agents --> models
  strategies --> agents
  tournament --> generate & analysis & protocol & metrics & strategies
  rng --> generate & protocol
```

## Data flow of one session

```text
seed ──► generateScenario ──► Domain + one UtilityFunction per party (private)
                                   │
                                   ├──► analyzeScenario ──► Pareto frontier, Nash point, max welfare
                                   │
agents (createAgent) ──► runSession({ utilities, agents, deadlineRounds, seed })
                                   │      each agent sees only its own utility function,
                                   │      its own random stream and the public offers
                                   ▼
                             SessionResult (trace, agreement, realised utilities)
                                   │
                                   └──► measureSession(result, analysis) ──► SessionMetrics
```

## Modules

| Module | Responsibility | Main exports |
|---|---|---|
| `rng.ts` | Seeded random streams: sfc32, seeded through splitmix32 and MurmurHash3's finaliser; string seeds hashed with FNV-1a; `deriveSeed` makes independent child seeds from a path. | `createRng`, `deriveSeed` |
| `domain.ts` | Issues with finite value lists; outcomes are integers in mixed radix, so per-outcome data lives in typed arrays. A shared value table per domain. | `createDomain`, `describeOutcome` |
| `utility.ts` | Linear additive utility functions with a reservation value and a per-turn discount factor; the utility of every outcome is precomputed. | `createUtility`, `utilityBand` |
| `generate.ts` | Random scenarios with a conflict parameter ρ; the pie-splitting scenario of Rubinstein's model. | `generateScenario`, `createPieScenario`, `rubinsteinShare` |
| `analysis.ts` | Exact outcome-space analysis by enumeration: Pareto frontier, Nash bargaining solution, maximum welfare, opposition. | `analyzeScenario`, `pearson` |
| `protocol.ts` | The stacked alternating offers protocol (SAOP) with a deadline and walk-away; agents are called in turn, observe every public action and cannot see each other's utilities. | `runSession` |
| `agents/bidding.ts` | Concession tactics: time-dependent (Boulware, Linear, Conceder) and absolute tit-for-tat. | `timeDependent`, `titForTat` |
| `agents/boa.ts` | The BOA agent: bidding strategy + opponent model + acceptance condition (AC_next plus last-turn acceptance). | `createBoaAgent` |
| `models/` | Opponent models: frequency (HardHeaded-style), Bayesian (after Hindriks and Tykhonov), oracle (the real utility, a reference). | `createFrequencyModel`, `createBayesianModel`, `createOracleModel` |
| `strategies.ts` | The seven named strategies used by the experiments and the demo. | `STRATEGIES`, `createAgent` |
| `metrics.ts` | Measures of a session against its scenario's analysis; means with 95 % intervals. | `measureSession`, `stat` |
| `tournament.ts` | Seated tournaments over generated scenarios, per-entrant summaries and pair matrices. | `runTournament`, `summarizeEntrants`, `pairMatrix` |

## Determinism

Every random choice draws from a stream derived from the configuration's seed by `deriveSeed`:
one stream per scenario (`seed / "scenario" / i`), per session (`seed / "session" / i / seats`)
and per agent inside a session (`session seed / "agent" / party`). Agents never share a stream,
so adding an agent or a scenario does not shift the random numbers of the others. The library uses
no clock, no `Math.random` and no unordered iteration whose order could change between runs. The
same configuration gives the same JSON byte for byte on the same JavaScript engine; the tests check
this with SHA-256 digests of whole tournaments and of two runs of the experiment script.

Floating-point results can differ between engines in the last digits of `Math.pow`, `Math.exp`
and `Math.log`, which the concession curves and the Bayesian model use. A different engine can
therefore change individual sessions; this was not tested.

## Trust boundaries

- Agents are trusted code running in the same process. The protocol catches an agent that throws
  or returns an invalid action and ends the session with `endedBy: "error"` (it reads each action
  once, hands the other parties a frozen copy and copes with values it cannot print), but it does
  not stop an agent from reading another party's utility function through shared memory if someone
  wires one in, nor from looping forever. The library is a simulator, not a sandbox for untrusted
  agents.
- The demo page runs entirely in the browser and makes no network request beyond its own files.
- `scripts/serve.ts` binds to 127.0.0.1 only, answers GET and HEAD, serves a fixed list of file
  types from `dist/site`, refuses dotfiles, paths that leave the folder (also through links) and
  requests whose Host header names another host, and sends a strict Content-Security-Policy.

## Size limits

Analysis enumerates the outcome space, so domains are limited to 100,000 outcomes by default
(`maxOutcomes` raises it) and issues to 65,536 values. Sessions are limited to 100,000 rounds. The
demo keeps domains under 20,000 outcomes so that a session and its plots take well under a second
(about 0.2 s at its largest settings in Chrome, `tests/browser/last-run.txt`). The two-party
Pareto frontier takes one O(N log N) sweep; with three or more parties the search is quadratic when
most outcomes are Pareto-optimal (before 0.1.1 two parties used it too, and a constant-sum demo
domain of 18,750 outcomes took about 3 s).
