# Decisions

Each entry: what was decided, why, and what was given up. Dates are when the decision was made.

## D1. TypeScript on Node 24, no runtime dependency (2026-12-25)

The library is plain TypeScript that Node 24 runs directly (type stripping), with `node:test` for
tests and `node:http` for the demo server. The published package has no runtime dependency; the
only development dependencies are TypeScript, Node's type definitions and the STIX Two Text font
package.
*Why:* the research ([../../../research/ronin-negotiate.md](../../../research/ronin-negotiate.md),
outside this repository) found mature Python (NegMAS) and Java (GENIUS, GeniusWeb) negotiation
platforms, and no maintained JavaScript or TypeScript library for classic multi-issue negotiation
in one search. A dependency-free TypeScript library runs in the browser and in Node unchanged,
which the demo needs.
*Given up:* NegMAS's and GENIUS's large collections of agents and domains, and their scientific
track record.

## D2. Outcomes are integers; analysis enumerates the outcome space (2026-12-25)

Outcomes are numbered in mixed radix, utilities are precomputed per outcome in `Float64Array`s,
and the Pareto frontier, Nash point and welfare maximum are exact. Domains are limited to 100,000
outcomes by default.
*Why:* exact references make the measures trustworthy and the code short; the typed arrays keep a
session fast.
*Given up:* very large domains, which would need sampling or search.

## D3. Stacked alternating offers protocol (2026-12-25)

SAOP (Aydoğan et al. 2017) for every session; it is Rubinstein's alternating offers with a deadline
when there are two parties, and the protocol of ANAC's multilateral leagues. Time is normalised as
turn / (turns − 1). Discounting is per turn, because in Rubinstein's model every proposal is one
period; this is what lets the analytic test compare the protocol with the closed-form equilibrium.

## D4. Every agent is a BOA agent (2026-12-25)

Bidding strategy, opponent model and acceptance strategy are separate parts (Baarslag et al.
2014). Bid selection draws from a band of width 0.05 above the target; without a model at random,
with a model the outcome rated best for the others.
*Why:* it isolates what an opponent model contributes: E2 changes only the selection rule and keeps
the concession curve.
*Given up:* agents whose model also changes their concession speed, which the literature also
studies.

## D5. Acceptance: AC_next plus last-turn acceptance (2026-12-25)

Agents accept an offer worth at least their next bid (AC_next) and, on their last turn, anything at
or above their reservation value.
*Why:* without the last-turn rule, the party with the very last turn of the session would refuse an
offer above its reservation value whenever it is below its next bid, and the session would end
without an agreement that party prefers to none. It is a deliberate choice that shapes the
agreement rates in RESULTS.md; its effect was not measured separately, and other acceptance
strategies would give other rates.

## D6. Absolute tit-for-tat in the agent's own utility, with a 0.02 opening concession (2026-12-25)

Faratin et al.'s imitative tactics reciprocate the opponent's concessions issue by issue. Here the
agent reciprocates in its own utility, because the opponent's utility is private. Without the
opening concession two copies wait for each other until the deadline.

## D7. The opponent models' constants are this project's (2026-12-25)

Frequency model: learning rate 0.2 / issues, evaluations (1 + count) / (1 + max count), after the
HardHeaded agent's idea. Bayesian model: issue-ranking and value-ranking hypotheses, Gaussian
likelihood with σ = 0.15 around an assumed linear concession from 1 to 0.5, at most 720 hypotheses
per factor, a factored posterior updated with the other factors at their means.
*Why:* the exact joint posterior over all weight and evaluation hypotheses grows exponentially with
the number of issues; the factored update is linear. The Hindriks and Tykhonov (2008) paper could
not be fetched during research (the request timed out), so its exact formulation was not checked;
the documentation says so wherever the model is described.

## D8. The oracle is a reference, never a contestant (2026-12-25)

The oracle uses the opponent's real utility. It appears in tables in italics and in figures as an
open circle, and is left out of E4 and E5.

## D9. Scenario generator with a conflict parameter (2026-12-25)

Flat-Dirichlet weights, uniform evaluations rescaled to [0, 1], a conflict parameter ρ that pulls a
party's weights towards another party's and its evaluations towards the mirror of that party's,
reservation values in [0, 0.3].
*Why:* ρ spreads scenarios from cooperative to constant-sum, which E5 needs. *Given up:* realism;
no real-world or ANAC domain is used (see Threats to validity in RESULTS.md).

## D10. Seeds: sfc32 streams derived by path (2026-12-25)

sfc32, seeded through splitmix32 and MurmurHash3's finaliser; string seeds through FNV-1a;
`deriveSeed(seed, ...path)` for every scenario, session and agent.
*Why:* small, fast, well-tested generators that behave the same in every JavaScript engine (32-bit
integer arithmetic), and independent streams that do not shift when a configuration grows.

## D11. Statistics: means with normal-approximation intervals and paired differences (2026-12-25)

Every ± is 1.96 standard errors. E2 uses common random numbers (the same scenario and session seed
for each selection rule) and reports paired differences.
*Why:* simple and honest about its limits. *Given up:* clustered intervals per scenario; the
intervals are too narrow because sessions on one scenario are correlated, and RESULTS.md says so.

## D12. The E3 probe offers the outcome worst for its opponent (2026-12-25)

A first version offered the probe's own best outcome. Opponents then accepted it in some sessions,
the number of sessions measured fell with time (25 of 60 at t = 1), and the curves suffered from
survivor bias. The probe now offers the outcome worst for its opponent, below the opponent's
reservation value, so no session ends early and n = 60 at every checkpoint. The probe uses the
opponent's real utility only to choose that constant offer.

## D13. The demo computes in the browser and is served by a small local server (2026-12-25)

The page runs the library compiled to JavaScript; the server only serves files. The server is ~150
lines of `node:http` rather than a third-party package: 127.0.0.1 only, GET and HEAD, a fixed list
of file types, no dotfiles, no path outside the site folder (also through links), a Host-header
check against DNS rebinding and a strict Content-Security-Policy. The demo's state lives in the URL
hash, so a view can be shared by copying its address.

## D14. Textbook art direction with a bundled OFL font (2026-12-25)

White page, black serif text in STIX Two Text (SIL Open Font License 1.1, bundled from
`@fontsource/stix-two-text`), outcome-space plots with fine grey dots, ochre (#b07a1e) and slate
(#4f6272) for the two agents, black for agreements and the Pareto frontier. The measured figures are
SVG written by `experiments/figures.ts` without a charting library, and are inlined into the demo
page at build time so that they use the page's font; opened on their own (for example in the
README), they fall back to Times.

## D15. Apache-2.0 (2026-12-25)

Apache License 2.0, with a NOTICE file. The bundled font keeps its own licence (OFL-1.1), shipped
next to the font files.

## D16. The Ronin Swarm example is an illustration only (2026-12-25)

`examples/swarm-arbitration.ts` invents three agents, three resources and their preferences to show
how the library could arbitrate shared resources (see [SWARM.md](SWARM.md)). It does not read or
call any Ronin Swarm code, and its numbers say nothing about real swarm workloads.

## D17. Agents judge offers by their discounted value (2026-12-25, review)

Found in the independent review: the agents compared undiscounted utilities, so in a discounted
domain most agreements left a party below its reservation value after discounting (108 of 117
agreements at δ = 0.98, reservation values 0.2 to 0.3, 60 rounds), against the documented rule
that no agent accepts anything below its reservation value. The smallest fix was taken: acceptance
compares realised values (u · δ^τ), the bidding target is raised to at least r / δ^τ, and an agent
that can no longer offer anything worth r walks away. The concession curves still ignore δ; a
discount-aware concession is a research question, not a bug fix. Given up: agreements in discounted
domains (108 of 120 test sessions now end with a walk-away). With δ = 1, the setting of every
experiment, nothing changes, and the experiment data stayed byte-identical.

## D18. The two-party Pareto frontier by one sweep (2026-12-25, review)

The general frontier search compares every outcome with the frontier found so far, which is
quadratic when most outcomes are Pareto-optimal: the demo's constant-sum domains (conflict 1, six
issues, 18,750 outcomes) took about 3 s and froze the page. Two parties now take an O(N log N)
sweep that compares utilities only, with the same outcomes in the same order (a test checks it
against brute force with ties and duplicates; the experiment data stayed byte-identical). Three or
more parties keep the general search, still quadratic in the worst case.

## D19. The protocol reads an action once and never throws on what an agent hands it (2026-12-25, review)

Found in the review: an agent that returned an action whose type was a BigInt, a cyclic object, an
action with a getter that throws, or that threw an object without a prototype, crashed `runSession`
instead of ending the session with `endedBy: "error"`; an outcome getter that changed between reads
was validated as one value and recorded as another. The protocol now reads `type` and `outcome`
once, describes any value with a printer that cannot throw, and gives observers a frozen copy.
`stopAfterTurns` now rejects negative, fractional and non-numeric values instead of ignoring them.
Agents remain trusted code: this hardens error reporting, it does not make a sandbox.

## D20. A browser check of the demo outside `npm test` (2026-12-25, review)

No test or capture drove the demo's Play animation, keyboard, Next seed button or narrow layouts.
`tests/browser/demo-controls.mjs` drives them in Chrome through playwright-core, which stays out of
the dependencies so that `npm install` and `npm test` need no browser. It fails on the two demo
defects found in the review (figures squashed below about 650 px; a 2.7 s freeze at conflict 1) and
passes after the fixes. Given up: it is run by hand, not by `npm test` or CI.
