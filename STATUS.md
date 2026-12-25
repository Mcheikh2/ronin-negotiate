# Ronin Negotiate (E04) — status

Updated 2026-12-25. Status: **alpha** (complete for the brief, not reviewed, tested on Windows 11 only).

## Done

| Step | State | Evidence |
|---|---|---|
| Research (8 web lookups) | done | `research/ronin-negotiate.md` in the studio's `research/` folder |
| Architecture | done | `ARCHITECTURE.md`, `docs/DECISIONS.md` (16 decisions) |
| Library | done | `src/`: domains, additive utilities, generator, exact analysis, SAOP for 2+ parties, seven strategies, frequency and Bayesian models, tournaments, measures |
| Tests | 58 of 58 passed | `npm test`, log in `tests/last-run.txt` (unit, Rubinstein check, determinism by SHA-256, experiment re-run, examples, server boundary) |
| Experiments | done | `npm run experiments`: E1 to E5, 11,180 sessions; tables, method and threats to validity in `docs/RESULTS.md` |
| Demo | done | `npm start`, http://127.0.0.1:47390/; screenshots 01 to 05 |
| Ronin Swarm write-up | done | `docs/SWARM.md`, `examples/swarm-arbitration.ts` |
| Open-source package | done | README, LICENSE, NOTICE, CONTRIBUTING, CODE_OF_CONDUCT, SECURITY, CHANGELOG, ROADMAP, ARCHITECTURE, THIRD_PARTY_NOTICES, templates, CI workflow (never run) |
| Newcomer check | passed | fresh clone: `npm ci`, typecheck, 58 tests, build, demo served and rendered |
| Release | done | `builds/ronin-negotiate/`: npm tarball from a fresh clone of the final commit, LICENSE, THIRD_PARTY_NOTICES.md, SHA256SUMS.txt, BUILD.txt |

## Not done or not tested

- Linux, macOS, browsers other than Chrome, Node versions other than 24.21.0.
- The CI workflow has never run.
- The demo's Play animation, keyboard shortcuts, Next seed button and narrow layout were not driven
  by a test or capture.
- Strategies and models not cross-checked against NegMAS or GENIUS; generated domains only.

## Next steps

1. Independent review.
2. Run CI on three platforms and compare the experiment data byte for byte.
3. ANAC domain import and a NegMAS cross-check (see `ROADMAP.md`).
