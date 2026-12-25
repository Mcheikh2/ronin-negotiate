# Changelog

All notable changes are listed here. The format follows Keep a Changelog, and the project uses
semantic versioning.

## [Unreleased]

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
