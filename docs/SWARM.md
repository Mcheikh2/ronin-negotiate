# Using negotiation to arbitrate shared resources in Ronin Swarm

[Ronin Swarm](../../../software/ronin-swarm) (a sibling project in the RONIN Labs workspace, not
part of this repository) runs teams of AI agents over a task queue with parallel workers, per-run
and per-agent token and cost budgets, and an append-only event log that drives both the live view
and the replay. Today its limits are fixed numbers set by the operator. This page describes how this
library could arbitrate those shared resources between agents, what the example in
`examples/swarm-arbitration.ts` measured, and what should be built first. Nothing here has been
connected to Ronin Swarm.

## The resources

Resources that several agents of one run compete for, and that can be split or ordered:

| Resource | As a negotiation issue | Values |
|---|---|---|
| Worker slots of a run | split among the agents | every split of W slots among n agents |
| The run's token or cost budget | split among the agents, in units | every split of B units |
| An exclusive resource (a local model server, a GPU, a repository lock) | order of access | the n! orders |
| Deadline or priority of a task | per agent | a few levels |

Each agent's preferences over these issues can be computed by code from what the run already knows
(pending tasks, their estimated tokens, which of them need the exclusive resource), with no language
model involved. Additive utilities with diminishing returns on shares are a reasonable start; their
main gap is complementarity (worker slots are worth little without tokens to use them), which an
additive model cannot express.

## The design

1. **Fallback first.** Each agent's reservation value is its utility under the operator's fixed
   fair-share rule, which is what Swarm does today. Agents in this library never offer or accept
   anything worth less than their reservation value (a test checks this for every pairing of the
   seven strategies, and since 0.1.1 another checks it after discounting), so a negotiated
   allocation can only improve on the fixed rule for every agent, and a failed negotiation costs
   nothing but the time it took. If Swarm discounts delay, expect many walk-aways: the agents'
   concession curves ignore the discount factor.
2. **Deadline.** SAOP with a deadline of R rounds ends after at most R × n turns. No negotiation can
   hold up a run.
3. **Deterministic replay.** A session is a pure function of the utility functions, the strategies,
   the deadline and the seed. Swarm's event log can record those inputs and the agreement; the replay
   can re-run the session and show every offer, as the demo of this project does.
4. **Two arbiters, chosen by who knows the preferences.**
   - If Swarm itself computes every agent's utility function (one operator, one machine), the
     agents' preferences are not private, and the simplest and best arbiter is **central**: compute
     the Nash bargaining solution with `analyzeScenario(utilities).nash` and apply it. It needs no
     negotiation, maximises the product of the agents' gains over the fallback, and is Pareto-optimal.
   - If the preferences are private (agents owned by different people or teams, or agents that
     evaluate offers with their own logic), a central arbiter would have to trust what each agent
     reports about itself, and agents could gain by misreporting. **Negotiation** (`runSession`)
     needs no such report: each agent only offers and accepts.

## What the example measured

`node examples/swarm-arbitration.ts` invents three agents (an indexer that needs worker slots, a
planner that needs tokens, a tester that needs the GPU early), six worker slots, a token budget in
twelfths and the order of a GPU window: 28 × 91 × 6 = 15,288 outcomes. Shares are worth the square
root of the fraction received; in the GPU window first is worth 1, second 0.5, third 0. Without
agreement the scheduler falls back to 2/2/2 slots, 4/4/4 twelfths and a random GPU order. Output of
the run on 2026-12-25 (Node 24.21.0, Windows 11, the machine of [RESULTS.md](RESULTS.md)):

| Quantity | Value |
|---|---|
| Fallback utilities (indexer, planner, tester) | 0.554, 0.566, 0.531 |
| Outcomes every agent prefers to the fallback | 505 of 15,288 |
| Central Nash bargaining solution | workers 5/0/1, tokens 0/12/0, GPU order tester > indexer > planner, utilities 0.698, 0.750, 0.722 |
| One negotiated session (indexer Bayesian learner, planner frequency learner, tester Boulware, 60 rounds, seed "swarm-example") | agreement in round 59: workers 5/1/0, tokens 1/9/2, GPU tester > indexer > planner; utilities 0.727, 0.690, 0.641 |
| 20 sessions with derived seeds, same agents | 19 agreements; mean round 59.2 of 60; Nash ratio 0.323 ± 0.105 |
| Smallest gain of any agent over its fallback, per session | from 0.000 (the session without agreement) to 0.144 |
| Wall time of the whole example (analysis + 21 sessions) | 0.97 s, measured once with `time node examples/swarm-arbitration.ts` |

**Reading.** Negotiation found allocations that every agent prefers to the fixed fair share in 19
of 20 sessions: the agents' different needs leave room for trades (the indexer takes most worker
slots, the planner most tokens, the tester the GPU first). But the time-dependent agents agreed at
the last moment (round 59 of 60 on average) and captured only about a third of the Nash product
that the central solution reaches (0.323 ± 0.105). With known preferences, the central Nash
solution is clearly better; negotiation is worth its cost only when the preferences really are
private. These numbers come from one invented scenario and say nothing about real Swarm workloads.

## What to build first, and what not to

1. A `fair-share` fallback and a central Nash arbiter in Swarm's dispatcher for the budget and
   worker-slot split, recorded in the event log. Small, deterministic, no protocol needed.
2. Only if agents with private preferences appear (several owners in one run): SAOP sessions with
   a short deadline between those agents, with the fallback unchanged.

Open problems before either is worth shipping:

- **Size.** Analysis enumerates the outcome space. Splitting W units among n agents has
  C(W + n − 1, n − 1) values: 91 for 12 units among 3 agents, about ten million for 20 units among
  10. Many agents need another formulation (one issue per agent with a feasibility constraint) or
  pairwise sessions, neither of which this library has.
- **Constraints.** The library has no notion of infeasible outcomes; feasibility (shares summing to
  the total) is built into the issue values here, which only works for small splits.
- **Opponent models for structured issues.** The Bayesian model ranks values; on a 91-value split
  issue it samples 720 of 91! rankings, which is far too few to learn from. A model that knows that
  an agent prefers a larger own share would be both smaller and more accurate.
- **Strategic reporting.** The central arbiter assumes truthful utilities. The Nash bargaining
  solution is not strategy-proof; with private preferences, use negotiation or a mechanism designed
  for truthfulness.
