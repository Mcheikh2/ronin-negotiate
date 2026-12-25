# Ronin Negotiate (E04) — status

Updated 2026-12-25. Status: **incomplete** (work has just started).

## Plan

1. Research: at most 8 web lookups; write `research/ronin-negotiate.md` (in the studio's `research/` folder).
2. `ARCHITECTURE.md`: modules, data flow, key decisions.
3. Library (`src/`, no runtime dependencies): seeded RNG, multi-issue domains and a seeded domain
   generator, additive utility functions, outcome-space analysis (Pareto frontier, Nash point,
   opposition), the stacked alternating offers protocol (2 and 3 parties), BOA-style agents
   (time-dependent Boulware / Linear / Conceder, relative tit-for-tat, frequency-model learner,
   Bayesian-model learner, oracle reference), tournaments and metrics.
4. Tests (`node:test`): unit tests, a determinism test, the demo server's boundary.
5. Experiment scripts (`npm run experiments`) that write `results/*.json`, `docs/figures/*.svg`
   and the generated tables of `docs/RESULTS.md`.
6. Browser demo on 127.0.0.1:47390: offer traces in outcome space, textbook art direction.
7. Screenshots (shot-web, termshot), inspected and iterated.
8. Open-source package, fresh-clone check, release tarball in `builds/ronin-negotiate/`.

## Next steps

- Research.
