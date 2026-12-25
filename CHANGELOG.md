# Changelog

All notable changes are listed here. The format follows Keep a Changelog, and the project uses
semantic versioning.

## [Unreleased]

## [0.1.1] - 2026-12-25

Fixes from the independent review (VERIFICATION.md). The experiment data is unchanged, byte for
byte.

### Fixed

- Agents ignored discount factors: in discounted domains most agreements left a party below its
  reservation value. They now compare discounted values, never offer or accept anything worth less
  than their reservation value after discounting, and walk away when no offer of theirs can reach it.
- The protocol crashed instead of ending the session with `endedBy: "error"` when an agent returned
  an action it could not print (a BigInt, a cyclic object), an action whose getter throws, or threw
  an object without a prototype; an outcome getter that changed between reads was checked as one
  outcome and recorded as another. Actions are now read once and observers get a frozen copy.
  `stopAfterTurns` rejects negative, fractional and non-numeric values instead of ignoring them.
- The two-party Pareto frontier took about 3 s on the demo's constant-sum domains (18,750 outcomes,
  all Pareto-optimal) and froze the page; it now takes one O(N log N) sweep.
- The demo squashed its figures sideways on screens narrower than about 650 px.
- `package-lock.json` lacked the package's `bin` entry, so `npm install` rewrote it.
- RESULTS.md and the README overstated two E2 findings: the learner's own utility rises by
  +0.003 ± 0.003 at band 0.02 (not "not measurably"), and the Bayesian model's Nash-ratio interval
  at band 0.1 excludes zero.
- The CI workflow ran on pushes to `main` only; the repository's branch is `master`.

### Added

- `tests/browser/demo-controls.mjs`, a browser check of the demo's controls (not part of
  `npm test`; it needs Chrome and playwright-core).
- 4 tests: discounted reservation values, hostile actions, frozen observations and the two-party
  frontier with ties and duplicates against brute force (62 in all); `stopAfterTurns` validation
  joins an existing test.

## [0.1.0] - 2026-12-25

First release, as experiment E04 of RONIN Labs.

### Added

- Library: seeded random streams; multi-issue domains; linear additive utility functions with
  reservation values and discount factors; a scenario generator with a conflict parameter; exact
  outcome-space analysis (Pareto frontier, Nash bargaining solution, maximum welfare, opposition).
- The stacked alternating offers protocol for two or more parties, with a deadline, walk-away and
  error reporting.
- BOA agents: Boulware, Linear and Conceder time-dependent tactics, absolute tit-for-tat, frequency
  and Bayesian opponent models, an oracle reference; AC_next with last-turn acceptance.
- Session measures and seeded tournaments with per-strategy summaries and pair matrices.
- Experiments E1 to E5 (`npm run experiments`) with generated tables and figures in
  `docs/RESULTS.md`.
- A browser demo (outcome space, replay, concession plot, the learner's beliefs, measured figures)
  and a static server bound to 127.0.0.1, also installed as `ronin-negotiate-demo`.
- Examples: a bilateral session, a small tournament, and resource arbitration between three agents.
- 58 tests, including the Rubinstein equilibrium, determinism of tournaments and of the experiment
  script, and the server's boundaries.
