# Verification of Ronin Negotiate (E04)

- **Date:** 2026-12-25
- **Reviewer:** verify agent, wave 2 (an independent reviewer; it did not build the project)
- **Reviewed:** the builder's last commit, `f4414861377a795a681a699d4248d6b02b924f13`
  ("Manifest and status: alpha, 58 of 58 tests, final test log and capture")
- **Verdict: verified with issues.** The build, the 58 tests, the deterministic experiments, the
  screenshots and the release were all reproduced. The review also found claims that were false
  (agents agreeing below their reservation value when utilities are discounted, the protocol
  crashing on some agent errors it was said to report, the demo freezing for about 3 s on one
  setting, figures squashed on narrow screens) and two overstated E2 findings. Each one is fixed or
  corrected in version 0.1.1. The open issues are listed at the end.

## Environment

| | |
|---|---|
| Machine | Windows 11 Pro 10.0.26300 x64, AMD Ryzen 9 7900X (24 logical CPUs), 63 GB RAM, shared with other agents' builds during the review |
| Runtime | Node.js v24.21.0, npm 11.6.2, Git Bash |
| Browser | Google Chrome (installed), headless, driven by playwright-core 1.66.1 (Apache-2.0) from the RONIN Labs studio's `tools/` folder |
| Capture tools | the studio's `tools/shot-web.mjs` and `tools/termshot.mjs`; `tools/mem-guard.sh` before heavy steps (21.6 to 24.4 GB free each time) |
| Ports | 47390 (demo), 47391 (pre-fix demo), 47394 and 47395 (installed package), all on 127.0.0.1 |

Wall-clock timings on this machine varied about twofold between runs (see the experiment times).

## Summary of claims and findings

| Builder's claim | Finding |
|---|---|
| `npm run build` works | Reproduced (fresh clone; 41 site files) |
| 58 of 58 tests pass | Reproduced: 58 passed, 0 failed, from a fresh clone |
| Newcomer path from a fresh clone | Reproduced with `npm ci`. The README's `npm install` rewrote `package-lock.json` (missing `bin` entry): **fixed** |
| Experiments are deterministic and reproduce the committed data | Reproduced twice: all six data files and four figures byte-identical |
| RESULTS.md numbers | Spot-checked against the raw JSON: tables correct; two E2 sentences overstated: **corrected** |
| No agent offers or accepts below its reservation value | True without discounting (0 violations in 896,045 actions of E1 and E4); **false with discounting** (108 of 117 agreements below): **fixed** |
| Protocol violations and exceptions become `endedBy: "error"` | **Partly false**: five kinds of hostile action crashed `runSession`: **fixed** |
| The demo keeps a session and its plots well under a second | **False at conflict ρ = 1** (2.0 to 3.2 s with 18,750 outcomes): **fixed** (40 to 50 ms) |
| Demo layout | Figures **squashed below about 650 px** wide: **fixed** |
| Screenshots are real captures | All eight are real; 01 to 05 recaptured byte-identical |
| Release tarball | `sha256sum -c` passed for 0.1.0; superseded by 0.1.1 |

## 1. Reproduction from a fresh clone of the builder's commit

All in `scratch/review-clone` (`git clone -q . scratch/review-clone`, HEAD `f441486`).

| Command | Result |
|---|---|
| `npm install` (the README's install step) | OK in 9.2 s, but `git status` showed `package-lock.json` modified: npm added the root package's `"bin": {"ronin-negotiate-demo": "dist/serve.js"}` |
| `npm ci --no-audit --no-fund` | "added 5 packages in 2s", tree clean, TypeScript 7.1.2 |
| `npm run typecheck` | exit 0 |
| `npm test` | `tests 58`, `pass 58`, `fail 0`, `skipped 0`, `duration_ms 6119` (the builder's log says 2.19 s; the machine was busy) |
| `npm run build` | OK, "build-site: 41 files in dist\site" |
| `npm start` | built and served http://127.0.0.1:47390/; page rendered; stopped by PID |
| `time npm run experiments` | exit 0, 14.5 s of wall time (E1 2,940 sessions in 2.07 s, E2 5,760 in 3.69 s, E3 240 in 0.94 s, E4 2,240 in 7.08 s). `git diff` showed changes only in `results/meta.json` and the timing table of `docs/RESULTS.md`; the six data files matched the SHA-256 digests in RESULTS.md and the figures were unchanged |
| `node examples/bilateral.ts` | agreement in round 32, Nash ratio 0.999 |
| `node examples/tournament.ts` | 54 sessions and the per-strategy table |
| `time node examples/swarm-arbitration.ts` | output identical in every number to screenshot 08 and `docs/SWARM.md` (15,288 outcomes, 954 Pareto-optimal, 19 of 20 sessions agree, mean round 59.2, Nash ratio 0.323 ± 0.105); 1.3 s (the builder recorded 0.97 s) |

## 2. Checking the results against the raw data

Read from `results/*.json` with short Node scripts:

- **E1:** every failed session outside the tit-for-tat pairs is in scenario 58 (36 sessions), the
  one scenario with no outcome both parties prefer to no agreement; tit-for-tat's failures spread
  over 15 scenarios. Matches the text.
- **E4:** agreement 95.625 %, Nash ratio 0.7065 ± 0.0109, one scenario without an agreeable outcome.
  Matches.
- **E5:** the two top opposition bins hold scenarios 47 (opposition 0.772, 80 outcomes, 35 of 36
  agreed), 56 (0.703, 12 outcomes, 30 of 36), 58 (0.920, 8 outcomes, none agreeable, 0 of 36) and 59
  (0.832, 21 outcomes, 36 of 36). Matches "8 to 80 outcomes" and the 50 % bin.
- **E3:** the quoted correlations and ranges match.
- **E2, overstated.** The paired differences (mean ± 95 % half-width, interval):

  | Band | Model | Δ Nash ratio | Δ learner's utility |
  |---:|---|---|---|
  | 0.02 | frequency | 0.0155 ± 0.0091 [0.0064, 0.0246] | 0.0032 ± 0.0032 [0.0001, 0.0064] |
  | 0.02 | bayesian | 0.0138 ± 0.0085 [0.0052, 0.0223] | 0.0030 ± 0.0029 [0.0002, 0.0059] |
  | 0.05 | frequency | 0.0087 ± 0.0090 [−0.0003, 0.0177] | −0.0006 ± 0.0046 |
  | 0.05 | bayesian | 0.0076 ± 0.0087 [−0.0010, 0.0163] | −0.0018 ± 0.0048 |
  | 0.1 | frequency | 0.0090 ± 0.0120 [−0.0029, 0.0210] | −0.0072 ± 0.0069 [−0.0141, −0.0002] |
  | 0.1 | bayesian | 0.0120 ± 0.0115 [0.0005, 0.0234] | −0.0047 ± 0.0069 |

  RESULTS.md said the Nash-ratio intervals "reach" zero at bands 0.05 and 0.1 (the Bayesian one at
  0.1 does not) and that the learner's own utility "does not rise measurably" (at band 0.02 it rises
  by +0.003 with both intervals just above zero; the intervals are too narrow anyway, as the threats
  to validity say). RESULTS.md, the README and the manifest now state this.

## 3. Exercising the claims

**Reservation values, undiscounted.** Every E1 and E4 session was replayed with its trace (a
script in the review's scratch folder, since deleted): E1, 2,940 sessions, 387,230 offers and
accepts, none below the acting party's reservation value, 2,866 agreements, none below; E4, 2,240
sessions, 508,815 actions, no violation, 2,142 agreements, none below.

**Reservation values, discounted.** 40 generated scenarios with δ = 0.98, reservation values 0.2 to
0.3, 60 rounds, pairings Boulware–Conceder, Boulware–Boulware and Bayesian–tit-for-tat (120
sessions), re-run at the end of the review on both versions:

| Code | Agreements | Below a discounted reservation value | Walk-aways | Deadlines | Offers below the proposer's discounted reservation value |
|---|---:|---:|---:|---:|---:|
| f441486 (before) | 117 | 108 | 0 | 3 | 3,680 |
| 0.1.1 (after) | 12 | 0 | 108 | 0 | 0 |

The agents compared undiscounted utilities. After the fix they never offer or accept below their
discounted reservation value; their concession curves still ignore δ, so most discounted sessions
now end in a walk-away (open issue 1).

**Hostile agents and options** (`runSession` with agents written to misbehave), before and after:

| Case | f441486 | 0.1.1 |
|---|---|---|
| action `{type: 1n}` | threw `TypeError: Do not know how to serialize a BigInt` | `endedBy: "error"`, "returned an unknown action: an object that cannot be shown" |
| unknown action with a cycle | threw `TypeError: Converting circular structure to JSON` | `endedBy: "error"` |
| getter on `type` that throws | threw `Error: getter` | `endedBy: "error"`, "returned an action that cannot be read: getter" |
| `outcome` getter valid on the first read, invalid later | threw `RangeError: not an outcome of domain …` | agreement on the outcome read once (3) |
| `throw Object.create(null)` | threw `TypeError: Cannot convert object to primitive value` | `endedBy: "error"`, "act failed: {}" |
| `stopAfterTurns: -1`, `NaN`, `2.5` | stopped at 0, ignored, stopped at 3 | `RangeError` for each |

**Pareto frontier cost.** `analyzeScenario` on the demo's largest constant-sum domain (ρ = 1, 6
issues of up to 7 values, 18,750 outcomes, all Pareto-optimal): 3,018 ms and 2,874 ms in Node
before; 8 ms and 17 ms after (ρ = 0.9: 24 and 9 ms before, 7 and 5 ms after). In Chrome, loading
that domain took 1,978 ms (seed 7) and 2,727 ms (seed 8) before, 50 and 40 ms after. Three parties
keep the general search: 31,500 outcomes, all Pareto-optimal, took 6,727 ms (open issue 4).

**Demo in Chrome.** A driver of the demo's controls (now `tests/browser/demo-controls.mjs`, 31
checks) covers the replay buttons, Play and Pause, the arrow keys and Space (also with a button
focused), Next seed, the address bar (including hostile values such as `seed=-5`, `rho=7`,
`a=<img src=x>`, `b=__proto__`, `turn=99999999`, all clamped or replaced by defaults, nothing
injected), editing the address while the page is open, the largest settings (6 issues, 18,750
outcomes, 400 rounds, two Bayesian learners: computed and drawn in 154 ms, one replay step 65 ms),
ρ = 1, no sideways scrolling at 1,000, 700 and 420 px, the figures' aspect ratio at those widths,
and the console (no error or warning). Results:

| Build | Result |
|---|---|
| f441486 (served from the fresh clone on port 47391) | 29 of 31, twice: "a domain with every outcome on the frontier loads in under a second" failed (2,741 and 2,676 ms) and "the figures keep their aspect ratio at 420 px" failed (Figure 1 drawn square, shown 1.573 times as tall as wide) |
| 0.1.1, working tree (port 47390) | 31 of 31 in each of six runs of the final script (one of them with playwright-core installed by `npm install --no-save playwright-core` in a clone instead of `PLAYWRIGHT_CORE`); last output in `tests/browser/last-run.txt` |
| 0.1.1, installed from the tarball (port 47394) | 31 of 31 |

**Demo server** (the clone's build, `curl` against 127.0.0.1:47390): `/`, `/index.html`,
`/INDEX.HTML`, `/LICENSE.txt`, `/THIRD_PARTY_NOTICES.txt`, `/js/demo/app.js`,
`/js/src/index.js`, `/fonts/OFL-STIX-Two-Text.txt` gave 200; `/../package.json`,
`/%2e%2e/package.json`, `/js/%2e%2e%2f%2e%2e%2fpackage.json`, `/..%5c..%5cpackage.json`,
`/.git/config`, `/index.html::$DATA`, `/index.html.`, `/figures`, `/js` and an absolute-form
request target gave 404; `Host: evil.example` 421; `Host: localhost:47390` and
`LOCALHOST:47390` 200; an empty Host 400; POST, OPTIONS and TRACE 405. Responses carry the
documented Content-Security-Policy (`default-src 'none'; script-src 'self'; …;
frame-ancestors 'none'`), `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`,
COOP, CORP, `X-Frame-Options: DENY` and `Cache-Control: no-cache`. The server listened on
127.0.0.1 only.

## 4. Screenshots

| File | Real | Note |
|---|---|---|
| `01-demo-session.png` | yes | Matches the caption (round 31, u 0.983 and 0.384); recaptured from 0.1.1's code with `demo-steps.json`: byte-identical |
| `02-demo-mid-replay.png` | yes | Move 40 of 62, table in progress; recaptured byte-identical |
| `03-demo-dynamics.png` | yes | Figures 2 and 3, r = 0.837; recaptured byte-identical |
| `04-demo-boulware-vs-tit-for-tat.png` | yes | Seed 3, ρ = 0.85, round 72; recaptured byte-identical |
| `05-measured-results.png` | yes | Figure 1 from the E1 data; recaptured byte-identical |
| `06-experiments-run.png` | yes | Terminal capture of the builder's 25.79 s run; its numbers match RESULTS.md's timing table |
| `07-tests-run.png` | yes | Was the builder's 58-test log; **recaptured** from the new `tests/last-run.txt` (62 of 62, version 0.1.1) |
| `08-swarm-example.png` | yes | Same numbers as the review's own run of the example |
| `review-narrow-420.png` | yes, new | 0.1.1 at 420 px: Figure 1 keeps its shape |
| `review-constant-sum.png` | yes, new | 0.1.1 at ρ = 1: all 18,750 outcomes on the frontier, agreement in round 52 |

Every PNG was opened and looked at. The commands for the two review captures are in
`docs/screenshots/README.md`; both ran with no console error.

## 5. Code, design and package review

- **Architecture.** Clear layers (random streams, domain, utility, generator and analysis,
  protocol, agents and models, strategies, tournaments, measures), no runtime dependency, erasable
  TypeScript that Node runs directly, seeds derived by path. The layering matches ARCHITECTURE.md.
- **Code quality.** Strict TypeScript, small modules with precise doc comments, tests that check
  against brute force (frontier, Nash point, utility bands) and by SHA-256 (determinism). The
  Rubinstein test gives both agents the equilibrium strategies, so it checks the protocol's timing
  and discounting, not that the library's agents find the equilibrium; EXPLANATION.md says so.
- **Performance hot spots.** The two-party frontier (fixed); the three-party frontier (open issue
  4); bid selection with a model (at most 512 candidates per bid) and the Bayesian update (at most
  720 hypotheses per factor) dominate a session, as documented.
- **Security boundaries.** The server and the demo's address-bar parsing held every probe above.
  Agents are trusted in-process code (documented): the protocol now reports misbehaving actions as
  errors but cannot stop an agent that loops forever or reads shared memory.
- **Licences.** Apache-2.0 with NOTICE. Development dependencies, confirmed in the lockfile:
  typescript 7.1.2 and @typescript/typescript-win32-x64 (Apache-2.0), @types/node 24.19.5 and
  undici-types (MIT), @fontsource/stix-two-text 6.0.0 (OFL-1.1, bundled with its licence text and
  credited). The review's browser check uses playwright-core 1.66.1 (Apache-2.0), which is not a
  dependency.
- **Design.** The textbook direction holds: white page, STIX Two Text, fine grey outcome dots, ochre
  and slate traces, booktabs-style tables, no gradients, glows or card stacks. Below about 650 px
  the plots were squashed (fixed); at 420 px the page now reads as one column with no sideways
  scrolling.
- **Open-source files.** README, LICENSE, NOTICE, CONTRIBUTING, CODE_OF_CONDUCT, SECURITY,
  CHANGELOG, ROADMAP, ARCHITECTURE, THIRD_PARTY_NOTICES, issue and pull-request templates, CI
  workflow, `.gitignore`, `.gitattributes`. The CI workflow ran on pushes to `main` while the
  repository's branch is `master` (fixed); it has still never run.

## 6. Fixes (commits on `master`)

| Commit | Change |
|---|---|
| `0ff8863` | Protocol: read each action once, give observers a frozen copy, describe hostile values without throwing, validate `stopAfterTurns`; 2 new tests and 3 new cases in an existing one |
| `b9e2ded` | Agents: compare discounted values, demand at least r / δ^τ, walk away when nothing can reach r; 1 new test |
| `23d827f` | Analysis: exact two-party Pareto frontier in one O(N log N) sweep, same outcomes in the same order; 1 new test against brute force with ties and duplicates |
| `2609dfd` | Demo: only the canvas width is set inline, so `height: auto` keeps the aspect ratio |
| `0ec4f40` | Lockfile: the package's `bin` entry, so `npm install` no longer rewrites it |
| `279b882` | Version 0.1.1; corrected E2 statements; docs for the fixes (README, RESULTS, EXPLANATION, ARCHITECTURE, SWARM, DECISIONS D17 to D20, ROADMAP, CHANGELOG, SECURITY); the browser check and its log; regenerated test log and screenshot 07; two review screenshots; CI on `master` |

## 7. After the fixes

| Command | Result |
|---|---|
| `npm run typecheck` (working tree) | exit 0 |
| `npm test > tests/last-run.txt 2>&1` (working tree) | `tests 62`, `pass 62`, `fail 0`, `duration_ms 2345` |
| `node experiments/run-all.ts --out scratch/review-exp-after` | exit 0, 15.3 s of wall time (E1 2.21 s, E2 4.03 s, E3 1.04 s, E4 7.71 s); the six data files and four figures byte-identical to the committed ones (`cmp`) |
| `npm run build` | OK, 41 site files |
| `node tests/browser/demo-controls.mjs` | 31 of 31 (above) |
| Fresh clone of `279b882`: `npm ci`, `npm run typecheck`, `npm test`, `npm run build`, `npm pack` | 5 packages in 1.7 s; exit 0; 62 of 62 in 2,177 ms; 41 site files; `ronin-negotiate-0.1.1.tgz`, 265.1 kB packed, 558.2 kB unpacked, 81 files, npm shasum `fab6cbfa56a3edcccb92f04fa897c67fd0377b85` |
| Another fresh clone of `279b882`: `npm install` | "added 5 packages", working tree clean |
| The tarball installed in an empty folder (`npm install ../release/ronin-negotiate-0.1.1.tgz`) | a JavaScript module importing `ronin-negotiate` ran a session (agreement, utilities 0.883 and 0.881, Nash ratio 1.000) and a discounted one (walk-away); a TypeScript consumer type-checked with `skipLibCheck: false` (exit 0); `node_modules/.bin/ronin-negotiate-demo --port 47395` served the demo (200, foreign Host 421); the packaged site passed the browser check (31 of 31) |

The release in `builds/ronin-negotiate/` replaces the 0.1.0 tarball with 0.1.1 packed from a fresh
clone. The commits after `279b882` change only VERIFICATION.md, STATUS.md and ronin.project.json,
none of which is in the package; `builds/ronin-negotiate/BUILD.txt` records the final re-pack, its
commit and its checksums.

## 8. Open issues

| Severity | Issue |
|---|---|
| medium | Agents' concession curves ignore discount factors. Since 0.1.1 they never agree below their discounted reservation value, but in discounted domains they mostly walk away (108 of 120 test sessions at δ = 0.98). The experiments use δ = 1, so no result covers discounting. |
| medium | Only Windows 11, Node 24.21.0 and headless Chrome were tested; the CI workflow (now triggered on `master`) has never run, so determinism across platforms and engines is unverified. |
| medium | Strategies and opponent models were written from the papers and never cross-checked against NegMAS or GENIUS; the Bayesian model's constants are the builder's own. |
| medium | The 95 % intervals treat sessions as independent and are too narrow; the E2 effects on the learner's own utility (±0.003) sit at the edge of those intervals and might not survive intervals clustered by scenario. |
| low | The Pareto frontier for three or more parties is quadratic when most outcomes are Pareto-optimal (6.7 s for 31,500 outcomes, roughly a minute at the 100,000-outcome limit). The demo is two-party only, so only library users can hit it. |
| low | The browser check runs by hand: it is outside `npm test` and CI and needs Chrome and playwright-core. |
| low | Tournament session seeds join seat ids with a vertical bar, so entrants whose ids contain one could share a random stream. |
| low | The README's images point to `docs/`, which the npm package does not ship (no `repository` field either), so they would not show on a package page. |

## 9. Processes and scratch

Processes started by the review, each stopped by its PID: the clone's `npm start` server (port
47390), the main folder's demo server (port 47390, PID 51348), two pre-fix demo servers (port
47391, PIDs 70480 and 69356), the packaged demo (port 47394, PID 27856) and the installed command
(port 47395, PID 70416). No process was left listening on 47390 to 47399. The scratch folder
(fresh clones, probe scripts, logs, captures) was deleted.
