# Ronin Negotiate (E04) — status

Updated 2026-12-25. Status: **alpha**, version 0.1.1. Independently reviewed on 2026-12-25:
**verified with issues** ([VERIFICATION.md](VERIFICATION.md)). Tested on Windows 11 only.

## Done

| Step | State | Evidence |
|---|---|---|
| Research (8 web lookups) | done | `research/ronin-negotiate.md` in the studio's `research/` folder |
| Architecture | done | `ARCHITECTURE.md`, `docs/DECISIONS.md` (20 decisions, D17 to D20 from the review) |
| Library | done | `src/`: domains, additive utilities, generator, exact analysis, SAOP for 2+ parties, seven strategies, frequency and Bayesian models, tournaments, measures |
| Tests | 62 of 62 passed | `npm test`, log in `tests/last-run.txt` (unit, Rubinstein check, determinism by SHA-256, experiment re-run, examples, server boundary, and the review's tests for discounting, hostile agents and frontier ties) |
| Browser check of the demo | 31 of 31 passed | `node tests/browser/demo-controls.mjs` with the demo running (needs Chrome and playwright-core), log in `tests/browser/last-run.txt` |
| Experiments | done, reproduced | `npm run experiments`: E1 to E5, 11,180 sessions; tables, method and threats to validity in `docs/RESULTS.md`; the review's two re-runs wrote byte-identical data |
| Demo | done | `npm start`, http://127.0.0.1:47390/; screenshots 01 to 05 and the two review captures |
| Ronin Swarm write-up | done | `docs/SWARM.md`, `examples/swarm-arbitration.ts` |
| Open-source package | done | README, LICENSE, NOTICE, CONTRIBUTING, CODE_OF_CONDUCT, SECURITY, CHANGELOG, ROADMAP, ARCHITECTURE, THIRD_PARTY_NOTICES, templates, CI workflow (never run) |
| Newcomer check | passed | fresh clone of the release commit: `npm ci` (and, separately, `npm install`, which leaves the tree clean), typecheck, 62 tests, build, pack |
| Independent review | done | `VERIFICATION.md`: six defects fixed in 0.1.1 (agents and discounting, protocol error reporting, demo freeze at conflict 1, narrow layout, lockfile, CI trigger), two E2 statements corrected, eight open issues |
| Release | done | `builds/ronin-negotiate/`: `ronin-negotiate-0.1.1.tgz` from a fresh clone, LICENSE, THIRD_PARTY_NOTICES.md, SHA256SUMS.txt, BUILD.txt |

## Not done or not tested

- Linux, macOS, browsers other than Chrome, Node versions other than 24.21.0.
- The CI workflow has never run.
- Agents in discounted domains: they no longer agree below their discounted reservation value, but
  their concession curves ignore the discount, so most such sessions end with a walk-away; no
  experiment uses discounting.
- Strategies and models not cross-checked against NegMAS or GENIUS; generated domains only.
- The three-party Pareto frontier is still quadratic in the worst case.

## Next steps

1. Run CI on three platforms and compare the experiment data byte for byte.
2. Discount-aware concession and a discounted E1.
3. ANAC domain import and a NegMAS cross-check (see `ROADMAP.md`).
