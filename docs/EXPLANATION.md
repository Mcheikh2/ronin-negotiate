# How Ronin Negotiate works

This page explains the model, the protocol, the agents and the measures, with pointers to the code.
The results are in [RESULTS.md](RESULTS.md); the reasons for the design choices are in
[DECISIONS.md](DECISIONS.md).

## 1. The problem

Two or more agents must agree on one outcome of a shared decision: how to split worker slots, a
budget, the order of a queue. The decision has several **issues** (each with a finite list of
values), and every agent has **private preferences** over the outcomes. No agent knows what the
others want. They exchange offers under a protocol with a deadline; if they do not agree in time,
each gets a fallback, its **reservation value**.

This is the setting of automated negotiation as studied in multi-agent systems since the 1990s,
and of the Automated Negotiating Agents Competition (ANAC) since 2010. Ronin Negotiate does not
use language models: every agent is a short, deterministic algorithm with a seeded random stream.

## 2. Domains and preferences (`domain.ts`, `utility.ts`)

A **domain** is a list of issues *I₁ … I_k*; issue *i* has *mᵢ* values. An **outcome** ω assigns one
value to every issue, so there are Π mᵢ outcomes. The library numbers outcomes in mixed radix
(issue 0 is the most significant digit) and keeps per-outcome data in typed arrays.

Each party *p* has a **linear additive utility function**

> u_p(ω) = Σᵢ w_{p,i} · e_{p,i}(ωᵢ),  with w_{p,i} ≥ 0, Σᵢ w_{p,i} = 1, e_{p,i}(v) ∈ [0, 1],

a **reservation value** r_p ∈ [0, 1) (its utility when there is no agreement) and a **discount
factor** δ_p ∈ (0, 1]. An agreement on an offer made at turn τ is worth u_p(ω) · δ_p^τ. Additive
utilities are the standard model of ANAC's multi-issue domains; they assume no interaction between
issues.

## 3. The protocol (`protocol.ts`)

Sessions follow the **stacked alternating offers protocol** (SAOP) of Aydoğan et al. (2017), which
for two parties is Rubinstein's (1982) alternating offers with a deadline:

- Parties act in a fixed order, one per **turn**; one **round** is one turn of every party.
  The deadline is a number of rounds, so a session has at most *T* = rounds × parties turns.
- On its turn a party **offers** an outcome (which replaces the offer on the table), **accepts**
  the offer on the table, or **ends** the negotiation (walks away).
- An offer becomes an **agreement** when every other party accepts it, one after another, before
  anyone makes a new offer. With two parties that is one accept.
- If the deadline passes or a party walks away, every party gets its reservation value.
- Every party sees every action. Nobody sees anyone else's utility function.

**Time** is normalised: turn τ happens at *t* = τ / (*T* − 1), so the first turn is at 0 and the
last at 1. Agents are told whether the current turn is their last.

An agent that throws or returns an invalid action ends the session with `endedBy: "error"` and the
message is kept, so a tournament can report the failure instead of hiding it. The protocol reads
each action once, passes the other parties a frozen copy of it, and describes values it cannot print
(a BigInt, a cyclic object, a getter that throws) instead of failing on them (since 0.1.1).

### The Rubinstein check

Rubinstein (1982) showed that in alternating-offers bargaining over a pie with discount factors
δ₁ and δ₂ and no deadline, the unique subgame-perfect equilibrium gives the first proposer the share
(1 − δ₂) / (1 − δ₁δ₂), agreed immediately. `tests/protocol.test.ts` builds a one-issue domain of
1,001 splits, gives both agents the stationary equilibrium strategies (offer the equilibrium split,
accept anything at least worth the equilibrium continuation) and checks that the protocol produces
immediate agreement at the predicted share (0.714… for δ = 0.9 and 0.8) within half a step of the
grid, and that a one-period delay discounts the realised utilities as the model says.

## 4. Agents (`agents/`, `strategies.ts`)

Every agent follows the **BOA architecture** of Baarslag et al. (2014): a **B**idding strategy
decides how much utility to demand, an **O**pponent model guesses what the others want, and an
**A**cceptance strategy decides when to say yes.

### Bidding: how much to demand

**Time-dependent tactics** (Faratin, Sierra and Jennings 1998), in utility space:

> target(t) = P_min + (P_max − P_min) · (1 − F(t)),  F(t) = k + (1 − k) · t^{1/e}

where P_max is the agent's best utility, P_min the larger of its reservation value and its worst
utility, and k = 0 here. The exponent *e* sets the shape: **Boulware** (e = 0.2) holds firm and
concedes near the deadline, **Linear** (e = 1) concedes steadily, **Conceder** (e = 2) concedes
early.

**Absolute tit-for-tat** (after Faratin et al.'s imitative tactics) answers moves in kind, in its
own utility: when the offer on the table becomes Δ better for it than at its previous turn, it
lowers its demand by Δ; when it becomes worse, it raises its demand by Δ. One opening concession
of 0.02 at its second bid keeps two copies from waiting for each other forever.

### Bid selection: which outcome to offer

The agent considers every outcome whose utility to itself lies in the band [target, target + 0.05].
Without an opponent model it picks one at random from its own seeded stream. With a model it picks
the one the model rates best for the others (the product of their estimated utilities; at most 512
candidates are rated, sampled when the band holds more). If the band is empty, it offers the
outcome just above it.

### Acceptance: when to say yes

**AC_next** (Baarslag, Hindriks and Jonker 2014): accept the offer on the table if it is worth at
least as much as the bid the agent was about to make. On its **last turn** an agent also accepts
anything at or above its reservation value, because it will not get another chance to accept.
No agent accepts or offers anything below its reservation value; a test checks this for all 49
pairings of the seven strategies.

With a discount factor δ < 1, an offer made at turn τ is worth u · δ^τ. Since 0.1.1 the agents
compare offers by that realised value, demand at least r / δ^τ of undiscounted utility, and walk
away once no offer of their own can reach r (they still accept an earlier offer on the table that
does); a second test checks at δ = 0.98 that no agreement and no offer falls below the reservation
value after discounting. The concession curves themselves ignore δ, so in discounted domains most
sessions end with a walk-away (108 of 120 in that test). Before 0.1.1 the agents ignored δ
entirely, and most discounted agreements left a party below its reservation value (found in
review).

### Opponent models (`models/`)

**Frequency model** (in the style of the HardHeaded agent, ANAC 2011; "frequency analysis" in
Baarslag et al.'s 2016 survey). An issue whose value the opponent keeps unchanged between two
consecutive offers is probably important to it: its weight grows by 0.2 / k, then the weights are
renormalised. A value the opponent offers often is probably good for it:
e(v) = (1 + count(v)) / (1 + max count).

**Bayesian model** (after Hindriks and Tykhonov 2008). Hypotheses about the ranking of the issue
weights (rank r of k gets weight 2(k − r + 1) / (k(k + 1))) and, per issue, about the ranking of its
values (rank r of m gets (m − r) / (m − 1)), with a uniform prior. Every opponent offer updates the
posterior with Bayes' rule under the assumption that the opponent concedes: an offer made at time t
should be worth about U′(t) = 1 − 0.5 t to it, with Gaussian noise σ = 0.15. The posterior is
factored (one factor for the weights, one per issue), and each factor is updated with the others at
their posterior means, so an update costs time linear in the number of hypotheses. When there are
more than 720 rankings, a seeded sample of 720 is used. The ranking families, the factoring and the
constants are this project's choices; the 2008 paper's exact formulation was not checked.

**Oracle** reads the opponent's real utility function. It is not a legitimate agent; it shows how
much a perfect model could add to a given bid-selection rule.

## 5. Analysis of the outcome space (`analysis.ts`)

Domains are small enough (at most 100,000 outcomes by default) to enumerate, so every measure is
exact:

- **Pareto frontier**: the outcomes no other outcome makes at least as good for everyone and better
  for someone. With two parties, outcomes are sorted by the first party's utility and one sweep
  keeps those whose second utility beats every one before them, in O(N log N) time. With three or
  more, outcomes are sorted by the sum of utilities and each is checked against the frontier found
  so far, which is quadratic when most outcomes are Pareto-optimal.
- **Nash bargaining solution** (Nash 1950): the outcome maximising Π_p (u_p − r_p) over the outcomes
  every party prefers to no agreement; the reservation values are the disagreement point.
- **Maximum social welfare**: the outcome maximising Σ_p u_p.
- **Opposition**: the distance from the all-ones point to the nearest outcome, a measure of how
  much the parties' interests conflict (0 when one outcome is best for everyone).

## 6. Measures (`metrics.ts`)

Per session: whether there was an agreement; each party's realised utility (its reservation value
without agreement); social welfare; the **Nash ratio**, the session's Nash product divided by the
largest one in the scenario (0 without agreement); the Euclidean **distance to the Pareto
frontier** and to the Nash point (agreements only); the round of agreement.

Means come with a 95 % interval half-width of 1.96 standard errors (normal approximation). Sessions
on the same scenario are not independent, so these intervals are narrower than they should be.
Where two variants are compared, the experiments use **common random numbers**: the same scenario
and session seed for both, so the opponent makes the same random choices, and the paired
differences cancel most of the scenario-to-scenario variation.

## 7. Scenarios (`generate.ts`)

`generateScenario(seed, spec)` draws the number of issues and values, then for every party: issue
weights from a flat Dirichlet distribution (normalised exponentials), and for every issue values
drawn uniformly and rescaled so that its best value scores 1 and its worst 0. A **conflict
parameter** ρ ∈ [0, 1] ties each later party to a randomly chosen earlier one: its weights are
mixed with that party's weights (weight ρ) and its evaluations with the mirror image (1 − e) of that
party's evaluations, then rescaled. ρ = 1 makes a constant-sum game between the two; ρ = 0 leaves
the profiles independent. Reservation values are drawn from a range, [0, 0.3] by default. Domains
larger than `maxOutcomes` (10,000 by default in the generator) have their largest issue reduced
until they fit.

## 8. Tournaments (`tournament.ts`)

`runTournament(config)` generates `scenarios` scenarios from the configuration's seed and plays
every seating of the entrants on each: every ordered pair for two parties (self-play included unless
`selfPlay: false`), every multiset of entrants for more parties, with the seat order rotated from
scenario to scenario so that every entrant opens about equally often. The result holds every
session's measures and is a pure function of the configuration.

## 9. Determinism

Every random choice draws from a stream derived from the seed: per scenario, per session and per
agent within a session (`deriveSeed` hashes a path such as `seed / "session" / 12 / "boulware|tit-for-tat"`).
No clock, no `Math.random`. The tests check that the same configuration gives byte-identical JSON
and that two runs of the experiment script write identical data and figures. Results are
deterministic on one JavaScript engine; other engines may round `Math.pow` or `Math.exp` differently
in the last digit, which can change individual sessions (not tested).

## 10. Cost

The full experiment run plays 11,180 sessions in one thread. The recorded run, on the machine of
[RESULTS.md](RESULTS.md) (Ryzen 9 7900X, Node 24.21) while other programs were busy on it, took
25.8 s of wall time: 762 two-party sessions per second in E1, 1,020 in E2 and 166 three-party
sessions per second in E4 (the generated table at the top of RESULTS.md). Earlier runs during
development, on a less loaded machine, were about twice as fast; their tables are in the git
history of RESULTS.md. Two re-runs in the review took 14.5 s and 15.3 s
([VERIFICATION.md](../VERIFICATION.md)). The cost of a session is dominated by bid selection with
a model (up to 512 candidate outcomes rated per bid) and by the Bayesian update (linear in the
number of hypotheses, at most 720 per factor).
