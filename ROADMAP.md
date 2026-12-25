# Roadmap

Ronin Negotiate is an experiment. These are the next steps that would make its results more useful,
in the order they would be done. None of them is scheduled.

## Next

1. **Run the CI workflow** on Linux, macOS and Windows and record which platforms pass; check that
   the experiment data is byte-identical across them.
2. **Import ANAC domains** (GENIUS XML and GeniusWeb JSON profiles) and repeat E1 and E2 on them.
3. **Cross-check against NegMAS**: run its implementations of the time-dependent agents on the same
   domains and compare agreement rates and utilities.
4. **Clustered intervals**: report confidence intervals clustered by scenario.

## Later

- Acceptance strategies beyond AC_next (AC_time, AC_combi) and models that change the concession
  speed, measured with the paired design of E2.
- Concession curves that account for discount factors (today agents in discounted domains mostly
  walk away rather than concede faster), and a discounted variant of E1.
- A faster Pareto frontier for three or more parties (the general search is quadratic when most
  outcomes are Pareto-optimal).
- Opponent models for structured issues (resource shares), see [docs/SWARM.md](docs/SWARM.md).
- Non-additive utilities and constrained outcome spaces.
- Three-party sessions in the demo.
- A central Nash-bargaining arbiter and a fair-share fallback, as sketched for Ronin Swarm.

## Not planned

- Language-model agents. Other projects do this; this one is about model-free, reproducible agents.
- A hosted service or accounts.
