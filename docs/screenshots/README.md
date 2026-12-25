# Screenshots

Every image here is a capture of the running demo or of a real command, made on 2026-12-25 on
Windows 11 Pro (10.0.26300) with Node.js 24.21.0. The capture tools are the RONIN Labs studio's
`tools/shot-web.mjs` (drives the installed Google Chrome) and `tools/termshot.mjs` (runs a command
and renders its real output); they are not part of this repository, and `$RONIN_ROOT` below is the
studio folder that holds them.

| File | What it shows |
|---|---|
| `01-demo-session.png` | The demo's default session (seed 7, 4 issues, ρ = 0.5, 60 rounds): a Bayesian learner (A, ochre) against a Conceder (B, slate) in outcome space, the Pareto frontier, the Nash point N, the agreement in round 31 and Table 1 with the measures. |
| `02-demo-mid-replay.png` | The same session replayed to move 40 of 62 with the slider: the ring marks the last move, Table 1 shows the session as in progress. |
| `03-demo-dynamics.png` | At move 40: Figure 2 (every offer valued by A and by B, round by round) and Figure 3 (what the Bayesian learner believes about B after 20 offers, r = 0.837), with the notes. |
| `04-demo-boulware-vs-tit-for-tat.png` | After choosing Boulware against tit-for-tat, seed 3, 80 rounds and ρ = 0.85 in the form and pressing Negotiate: a high-conflict domain whose long frontier the offers follow; agreement in round 72. |
| `05-measured-results.png` | The demo's "Measured results" section: Figure 1 of [RESULTS.md](../RESULTS.md) (mean utility of each strategy against its opponents', from E1) and the top of Figure 2, drawn from the measured data. |
| `06-experiments-run.png` | `time npm run experiments`, the run whose numbers are in RESULTS.md (25.8 s of wall time). |
| `07-tests-run.png` | The final `npm test` output saved in [tests/last-run.txt](../../tests/last-run.txt): 62 tests, 62 passed (version 0.1.1, recaptured in the review). |
| `08-swarm-example.png` | `node examples/swarm-arbitration.ts`, the resource arbitration example of [SWARM.md](../SWARM.md). |
| `review-narrow-420.png` | Review capture of version 0.1.1: the default session on a 420 px wide screen; Figure 1 keeps its square shape (before 0.1.1 it was squashed sideways below about 650 px). |
| `review-constant-sum.png` | Review capture of version 0.1.1: conflict ρ = 1 with 6 issues of up to 7 values, a constant-sum domain where all 18,750 outcomes are Pareto-optimal; agreement in round 52. Before 0.1.1 this domain took about 3 s to analyse and froze the page. |

Screenshots 01 to 05 were captured again in the review, from a build with the review's code fixes
(those of version 0.1.1) and the same steps, and came out byte-identical to the files here.

## How they were made

Screenshots 01 to 05, with the demo running (`npm run build`, then `npm run demo`, which serves
http://127.0.0.1:47390/; `npm start` does both), from the repository folder. The steps (wait for the page, move the replay
slider, scroll, fill the form and press Negotiate) are in `demo-steps.json`:

```sh
node "$RONIN_ROOT/tools/shot-web.mjs" --url "http://127.0.0.1:47390/" --steps docs/screenshots/demo-steps.json --width 1440 --height 900 --fail-on-error
```

Screenshot 06, from the repository folder in Git Bash (`pwd -W` prints its Windows path):

```sh
node "$RONIN_ROOT/tools/termshot.mjs" --out docs/screenshots/06-experiments-run.png --cwd "$(pwd -W)" --title "ronin-negotiate: npm run experiments" --max-lines 70 -- "time npm run experiments"
```

Screenshot 07, from the saved test log:

```sh
npm test > tests/last-run.txt 2>&1
node "$RONIN_ROOT/tools/termshot.mjs" --out docs/screenshots/07-tests-run.png --input tests/last-run.txt --label "npm test" --exit-code 0 --title "ronin-negotiate: npm test (tests/last-run.txt)" --max-lines 110
```

Screenshot 08:

```sh
node "$RONIN_ROOT/tools/termshot.mjs" --out docs/screenshots/08-swarm-example.png --cwd "$(pwd -W)" --title "ronin-negotiate: resource arbitration example" -- "node examples/swarm-arbitration.ts"
```

The capture of 06 re-runs every experiment, which rewrites `results/meta.json` and the timing
table of RESULTS.md (the data files come out byte-identical).

The review screenshots, with the demo running as for 01 to 05:

```sh
node "$RONIN_ROOT/tools/shot-web.mjs" --url "http://127.0.0.1:47390/" --out docs/screenshots/review-narrow-420.png --width 420 --height 900 --wait-for "html[data-ready=true]" --fail-on-error
node "$RONIN_ROOT/tools/shot-web.mjs" --url "http://127.0.0.1:47390/#seed=7&issues=6&values=7&rho=1&rounds=60&a=bayesian&b=conceder" --out docs/screenshots/review-constant-sum.png --width 1440 --height 900 --wait-for "html[data-ready=true]" --fail-on-error
```
