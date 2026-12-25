/**
 * Seeded tournaments: every seating of the entrants plays on every generated scenario.
 * The whole result is a pure function of the configuration, so the same configuration (and
 * seed) gives the same JSON, byte for byte, on the same JavaScript engine.
 */
import { analyzeScenario } from "./analysis.ts";
import { type Scenario, type ScenarioSpec, generateScenario } from "./generate.ts";
import { type SessionMetrics, type Stat, measureSession, stat } from "./metrics.ts";
import { runSession } from "./protocol.ts";
import { type Seed, deriveSeed } from "./rng.ts";
import { type AgentSpec, createAgentFromSpec } from "./strategies.ts";

export interface Entrant {
  readonly id: string;
  readonly label: string;
  readonly spec: AgentSpec;
}

export interface TournamentConfig {
  readonly name: string;
  readonly seed: Seed;
  /** Number of generated scenarios. */
  readonly scenarios: number;
  readonly scenarioSpec: ScenarioSpec;
  readonly deadlineRounds: number;
  readonly entrants: readonly Entrant[];
  /** Parties per session; must match scenarioSpec.parties (default 2). */
  readonly parties?: number;
  /** Whether an entrant may meet copies of itself. Default true. */
  readonly selfPlay?: boolean;
  /**
   * "permutations": every ordered seating (default for two parties).
   * "combinations": every multiset of entrants once per scenario, with the seat order rotated from
   * scenario to scenario so that each entrant opens about equally often (default for more parties).
   */
  readonly seating?: "permutations" | "combinations";
}

export interface ScenarioRecord {
  readonly index: number;
  readonly seed: number;
  readonly issues: number;
  readonly outcomes: number;
  readonly rho: number;
  readonly opposition: number;
  readonly agreeable: number;
  readonly frontier: number;
}

export interface SessionRecord {
  readonly scenario: number;
  /** Entrant id per seat; seat 0 opens. */
  readonly seats: readonly string[];
  readonly metrics: SessionMetrics;
}

export interface TournamentResult {
  readonly config: TournamentConfig;
  readonly scenarios: readonly ScenarioRecord[];
  readonly sessions: readonly SessionRecord[];
}

export interface TournamentHooks {
  /** Called after each scenario with the number of scenarios done. */
  readonly onScenario?: (done: number, total: number) => void;
}

function multisets(count: number, size: number, repeat: boolean): number[][] {
  const out: number[][] = [];
  const walk = (start: number, acc: number[]): void => {
    if (acc.length === size) {
      out.push([...acc]);
      return;
    }
    for (let i = start; i < count; i++) {
      acc.push(i);
      walk(repeat ? i : i + 1, acc);
      acc.pop();
    }
  };
  walk(0, []);
  return out;
}

function permutations(count: number, size: number, repeat: boolean): number[][] {
  const out: number[][] = [];
  const walk = (acc: number[]): void => {
    if (acc.length === size) {
      out.push([...acc]);
      return;
    }
    for (let i = 0; i < count; i++) {
      if (!repeat && acc.includes(i)) continue;
      acc.push(i);
      walk(acc);
      acc.pop();
    }
  };
  walk([]);
  return out;
}

/** The seatings (entrant indices per seat) played on scenario `index`. */
export function seatings(config: TournamentConfig, index: number): number[][] {
  const parties = config.parties ?? config.scenarioSpec.parties ?? 2;
  const repeat = config.selfPlay ?? true;
  const mode = config.seating ?? (parties === 2 ? "permutations" : "combinations");
  const count = config.entrants.length;
  if (mode === "permutations") return permutations(count, parties, repeat);
  return multisets(count, parties, repeat).map((m) => {
    const shift = index % parties;
    return [...m.slice(shift), ...m.slice(0, shift)];
  });
}

export function validateConfig(config: TournamentConfig): void {
  const parties = config.parties ?? config.scenarioSpec.parties ?? 2;
  if ((config.scenarioSpec.parties ?? 2) !== parties) throw new RangeError("parties and scenarioSpec.parties disagree");
  if (!Number.isInteger(config.scenarios) || config.scenarios < 1 || config.scenarios > 10_000) {
    throw new RangeError(`scenarios must be an integer in [1, 10000], got ${config.scenarios}`);
  }
  if (config.entrants.length < 1) throw new RangeError("a tournament needs entrants");
  const ids = new Set(config.entrants.map((e) => e.id));
  if (ids.size !== config.entrants.length) throw new RangeError("entrant ids must be unique");
  if ((config.selfPlay ?? true) === false && config.entrants.length < parties) {
    throw new RangeError("without self-play a tournament needs at least as many entrants as parties");
  }
}

/** Generates scenario `index` of a tournament (exposed so that experiments and the demo can re-create it). */
export function tournamentScenario(config: TournamentConfig, index: number): Scenario {
  return generateScenario(deriveSeed(config.seed, "scenario", index), config.scenarioSpec);
}

export function runTournament(config: TournamentConfig, hooks: TournamentHooks = {}): TournamentResult {
  validateConfig(config);
  const scenarios: ScenarioRecord[] = [];
  const sessions: SessionRecord[] = [];
  for (let index = 0; index < config.scenarios; index++) {
    const scenario = tournamentScenario(config, index);
    const analysis = analyzeScenario(scenario.utilities);
    scenarios.push({
      index,
      seed: scenario.seed,
      issues: scenario.domain.issues.length,
      outcomes: scenario.domain.size,
      rho: scenario.rho,
      opposition: analysis.opposition,
      agreeable: analysis.agreeable,
      frontier: analysis.frontier.length,
    });
    for (const seating of seatings(config, index)) {
      const seats = seating.map((e) => (config.entrants[e] as Entrant).id);
      const agents = seating.map((e, p) => {
        const entrant = config.entrants[e] as Entrant;
        return createAgentFromSpec(entrant.spec, `${entrant.label} #${p}`, entrant.spec.model === "oracle" ? scenario.utilities : undefined);
      });
      const result = runSession({
        utilities: scenario.utilities,
        agents,
        deadlineRounds: config.deadlineRounds,
        seed: deriveSeed(config.seed, "session", index, seats.join("|")),
      });
      if (result.error) throw new Error(`session failed (scenario ${index}, seats ${seats.join(" vs ")}): ${result.error.message}`);
      sessions.push({ scenario: index, seats, metrics: measureSession(result, analysis) });
    }
    hooks.onScenario?.(index + 1, config.scenarios);
  }
  return { config, scenarios, sessions };
}

export interface EntrantSummary {
  readonly id: string;
  readonly label: string;
  /** Sessions the entrant took part in (a self-play session counts once). */
  readonly sessions: number;
  readonly agreementRate: number;
  /** Realised utility of the entrant's own seats. */
  readonly ownUtility: Stat;
  /** Mean realised utility of the other seats in its sessions. */
  readonly othersUtility: Stat;
  readonly socialWelfare: Stat;
  readonly nashRatio: Stat;
  /** Agreements only. */
  readonly paretoDistance: Stat;
  /** Agreements only. */
  readonly round: Stat;
}

/** Per-entrant summary over every session it took part in. */
export function summarizeEntrants(result: TournamentResult): EntrantSummary[] {
  return result.config.entrants.map((entrant) => {
    const own: number[] = [];
    const others: number[] = [];
    const mine = result.sessions.filter((s) => s.seats.includes(entrant.id));
    for (const s of mine) {
      s.seats.forEach((id, seat) => {
        const u = s.metrics.utilities[seat] as number;
        if (id === entrant.id) own.push(u);
      });
      const otherSeats = s.seats.map((id, seat) => ({ id, seat })).filter((x) => x.id !== entrant.id);
      if (otherSeats.length > 0) {
        others.push(otherSeats.reduce((a, x) => a + (s.metrics.utilities[x.seat] as number), 0) / otherSeats.length);
      }
    }
    const agreed = mine.filter((s) => s.metrics.agreement);
    return {
      id: entrant.id,
      label: entrant.label,
      sessions: mine.length,
      agreementRate: mine.length === 0 ? Number.NaN : agreed.length / mine.length,
      ownUtility: stat(own),
      othersUtility: stat(others),
      socialWelfare: stat(mine.map((s) => s.metrics.socialWelfare)),
      nashRatio: stat(mine.map((s) => s.metrics.nashRatio)),
      paretoDistance: stat(agreed.map((s) => s.metrics.paretoDistance)),
      round: stat(agreed.map((s) => s.metrics.round)),
    };
  });
}

export interface PairCell {
  readonly row: string;
  readonly column: string;
  readonly sessions: number;
  readonly agreementRate: number;
  /** Mean realised utility of the row entrant against the column entrant (both seat orders). */
  readonly rowUtility: number;
  readonly nashRatio: number;
}

/** Two-party tournaments only: the row entrant's results against each column entrant. */
export function pairMatrix(result: TournamentResult): PairCell[] {
  const cells: PairCell[] = [];
  for (const row of result.config.entrants) {
    for (const column of result.config.entrants) {
      const utilities: number[] = [];
      const nash: Array<number | null> = [];
      let agreements = 0;
      let count = 0;
      for (const s of result.sessions) {
        if (s.seats.length !== 2) throw new RangeError("pairMatrix() is defined for two-party tournaments");
        const [a, b] = s.seats as [string, string];
        const seats: number[] = [];
        if (a === row.id && b === column.id) seats.push(0);
        if (b === row.id && a === column.id) seats.push(1);
        // In self-play (row = column) both seats are the row entrant: count the session once, average both seats.
        if (seats.length === 0) continue;
        count++;
        if (s.metrics.agreement) agreements++;
        nash.push(s.metrics.nashRatio);
        utilities.push(seats.reduce((acc, seat) => acc + (s.metrics.utilities[seat] as number), 0) / seats.length);
      }
      cells.push({
        row: row.id,
        column: column.id,
        sessions: count,
        agreementRate: count === 0 ? Number.NaN : agreements / count,
        rowUtility: stat(utilities).mean,
        nashRatio: stat(nash).mean,
      });
    }
  }
  return cells;
}
