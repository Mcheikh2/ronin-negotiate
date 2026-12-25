/**
 * Ronin Negotiate: multi-agent negotiation simulations without language models.
 *
 * The public API, in the order a session is built:
 *   domain → utility functions (or generateScenario) → analyzeScenario → agents → runSession → measureSession,
 * and runTournament to play many sessions over generated scenarios.
 */
export { type Seed, type Rng, createRng, deriveSeed, seedToInt } from "./rng.ts";
export {
  type Issue,
  type Outcome,
  type Domain,
  type DomainOptions,
  DEFAULT_MAX_OUTCOMES,
  createDomain,
  decodeOutcome,
  encodeOutcome,
  describeOutcome,
  isOutcome,
  valueOf,
} from "./domain.ts";
export { type AdditiveProfile, type UtilityFunction, createUtility, validateProfile, utilityBand } from "./utility.ts";
export {
  type OutcomePoint,
  type ScenarioAnalysis,
  analyzeScenario,
  paretoFrontier,
  dominates,
  distance,
  distanceToFrontier,
  nashProduct,
  pearson,
} from "./analysis.ts";
export {
  type Action,
  type Agent,
  type AgentContext,
  type TurnState,
  type ObservedAction,
  type TraceEntry,
  type EndReason,
  type SessionResult,
  type SessionOptions,
  MAX_DEADLINE_ROUNDS,
  runSession,
} from "./protocol.ts";
export { type OpponentModel, estimateAll } from "./models/model.ts";
export { type FrequencyModelOptions, createFrequencyModel } from "./models/frequency.ts";
export { type BayesianModelOptions, createBayesianModel } from "./models/bayesian.ts";
export { createOracleModel } from "./models/oracle.ts";
export {
  type BiddingStrategy,
  type TimeDependentOptions,
  type TitForTatOptions,
  timeDependent,
  timeDependentTarget,
  titForTat,
} from "./agents/bidding.ts";
export { type BoaAgent, type BoaOptions, type ModelKind, createBoaAgent } from "./agents/boa.ts";
export {
  type AgentSpec,
  type BiddingSpec,
  type StrategyId,
  type StrategyInfo,
  BOULWARE_E,
  STRATEGIES,
  strategyInfo,
  createAgent,
  createAgentFromSpec,
} from "./strategies.ts";
export { type Scenario, type ScenarioSpec, generateScenario, createPieScenario, rubinsteinShare } from "./generate.ts";
export { type SessionMetrics, type Stat, measureSession, stat } from "./metrics.ts";
export {
  type Entrant,
  type TournamentConfig,
  type TournamentResult,
  type TournamentHooks,
  type ScenarioRecord,
  type SessionRecord,
  type EntrantSummary,
  type PairCell,
  runTournament,
  summarizeEntrants,
  pairMatrix,
  seatings,
  tournamentScenario,
  validateConfig,
} from "./tournament.ts";
