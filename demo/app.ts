/**
 * The browser demo: one bilateral negotiation on a generated domain, drawn in outcome space and
 * replayable turn by turn. Everything runs in the page with the library itself; the server only
 * serves files. The state lives in the URL hash, so every view can be linked and re-created.
 */
import {
  type BoaAgent,
  STRATEGIES,
  type Scenario,
  type ScenarioAnalysis,
  type SessionMetrics,
  type SessionResult,
  type StrategyId,
  analyzeScenario,
  createAgent,
  deriveSeed,
  describeOutcome,
  estimateAll,
  generateScenario,
  measureSession,
  pearson,
  runSession,
  strategyInfo,
} from "../src/index.ts";
import { COLORS, type Scale, axes, dot, hline, label, path, prepare, px, py, variable, vline } from "./plot.ts";

interface Settings {
  seed: number;
  issues: number;
  values: number;
  rho: number;
  rounds: number;
  a: StrategyId;
  b: StrategyId;
  /** Number of turns shown; null means the whole session. */
  turn: number | null;
}

const DEFAULTS: Settings = { seed: 7, issues: 4, values: 6, rho: 0.5, rounds: 60, a: "bayesian", b: "conceder", turn: null };
const LIMITS = { seed: [0, 999_999], issues: [2, 6], values: [2, 7], rho: [0, 1], rounds: [5, 400] } as const;
const IDS = STRATEGIES.map((s) => s.id);
const MAX_OUTCOMES = 20_000;

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing element #${id}`);
  return el as T;
};

function clampInt(v: unknown, [lo, hi]: readonly [number, number], fallback: number): number {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
}

function clampFloat(v: unknown, [lo, hi]: readonly [number, number], fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n * 100) / 100)) : fallback;
}

function readHash(): Settings {
  const p = new URLSearchParams(location.hash.slice(1));
  const id = (key: string, fallback: StrategyId): StrategyId => {
    const v = p.get(key);
    return v && (IDS as readonly string[]).includes(v) ? (v as StrategyId) : fallback;
  };
  const turnRaw = p.get("turn");
  return {
    seed: clampInt(p.get("seed") ?? DEFAULTS.seed, LIMITS.seed, DEFAULTS.seed),
    issues: clampInt(p.get("issues") ?? DEFAULTS.issues, LIMITS.issues, DEFAULTS.issues),
    values: clampInt(p.get("values") ?? DEFAULTS.values, LIMITS.values, DEFAULTS.values),
    rho: clampFloat(p.get("rho") ?? DEFAULTS.rho, LIMITS.rho, DEFAULTS.rho),
    rounds: clampInt(p.get("rounds") ?? DEFAULTS.rounds, LIMITS.rounds, DEFAULTS.rounds),
    a: id("a", DEFAULTS.a),
    b: id("b", DEFAULTS.b),
    turn: turnRaw === null ? null : clampInt(turnRaw, [0, 1_000_000], 0),
  };
}

function writeHash(s: Settings): void {
  const p = new URLSearchParams({
    seed: String(s.seed),
    issues: String(s.issues),
    values: String(s.values),
    rho: String(s.rho),
    rounds: String(s.rounds),
    a: s.a,
    b: s.b,
  });
  if (s.turn !== null) p.set("turn", String(s.turn));
  history.replaceState(null, "", `#${p.toString()}`);
}

interface Model {
  settings: Settings;
  scenario: Scenario;
  analysis: ScenarioAnalysis;
  result: SessionResult;
  metrics: SessionMetrics;
  sessionSeed: number;
}

function scenarioFor(s: Settings): Scenario {
  return generateScenario(deriveSeed(s.seed, "demo-domain"), {
    issues: [s.issues, s.issues],
    values: [Math.max(2, s.values - 2), s.values],
    opposition: [s.rho, s.rho],
    reservation: [0, 0.3],
    maxOutcomes: MAX_OUTCOMES,
  });
}

function agentsFor(m: Pick<Model, "settings" | "scenario">): [BoaAgent, BoaAgent] {
  const oracle = m.scenario.utilities;
  return [createAgent(m.settings.a, oracle), createAgent(m.settings.b, oracle)];
}

function compute(s: Settings): Model {
  const scenario = scenarioFor(s);
  const analysis = analyzeScenario(scenario.utilities);
  const sessionSeed = deriveSeed(s.seed, "demo-session", s.a, s.b, s.rounds);
  const result = runSession({ utilities: scenario.utilities, agents: agentsFor({ settings: s, scenario }), deadlineRounds: s.rounds, seed: sessionSeed });
  return { settings: s, scenario, analysis, result, metrics: measureSession(result, analysis), sessionSeed };
}

const f3 = (x: number | null): string => (x === null || !Number.isFinite(x) ? "—" : x.toFixed(3));

// ------------------------------------------------------------------ Figure 1: outcome space

function drawSpace(m: Model, shown: number): void {
  const canvas = $<HTMLCanvasElement>("space");
  const size = 560;
  const ctx = prepare(canvas, size, size);
  const s: Scale = { box: { x: 62, y: 18, w: size - 84, h: size - 84 }, x0: 0, x1: 1, y0: 0, y1: 1 };
  const [ua, ub] = m.scenario.utilities as [Scenario["utilities"][number], Scenario["utilities"][number]];

  // Every outcome as a fine grey dot.
  ctx.fillStyle = COLORS.dot;
  for (let o = 0; o < m.scenario.domain.size; o++) {
    ctx.fillRect(px(s, ua.table[o] as number) - 0.8, py(s, ub.table[o] as number) - 0.8, 1.6, 1.6);
  }
  // Disagreement point and reservation lines.
  const ra = ua.reservation;
  const rb = ub.reservation;
  vline(ctx, px(s, ra), py(s, 1), py(s, 0), COLORS.grey, 0.8, [3, 4]);
  hline(ctx, px(s, 0), px(s, 1), py(s, rb), COLORS.grey, 0.8, [3, 4]);
  dot(ctx, px(s, ra), py(s, rb), 2.4, COLORS.paper, COLORS.ink, 1);
  label(ctx, "d", px(s, ra) - 6, py(s, rb) + 15, { italic: true, size: 14, align: "right" });
  // Pareto frontier.
  const frontier = m.analysis.frontier.map((p) => [px(s, p.utilities[0] as number), py(s, p.utilities[1] as number)] as [number, number]);
  path(ctx, frontier, COLORS.ink, 0.9);
  for (const [x, y] of frontier) dot(ctx, x, y, 1.7, COLORS.ink);
  // Nash bargaining solution.
  if (m.analysis.nash) {
    const nx = px(s, m.analysis.nash.utilities[0] as number);
    const ny = py(s, m.analysis.nash.utilities[1] as number);
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(nx - 6, ny - 6);
    ctx.lineTo(nx + 6, ny + 6);
    ctx.moveTo(nx - 6, ny + 6);
    ctx.lineTo(nx + 6, ny - 6);
    ctx.stroke();
    label(ctx, "N", nx + 8, ny - 7, { italic: true, size: 14, halo: true });
  }
  // Offer traces, up to the shown turn.
  const entries = m.result.trace.slice(0, shown);
  for (const [party, color] of [[0, COLORS.ochre], [1, COLORS.slate]] as const) {
    const pts = entries
      .filter((e) => e.party === party && e.type === "offer")
      .map((e) => [px(s, ua.table[e.outcome as number] as number), py(s, ub.table[e.outcome as number] as number)] as [number, number]);
    path(ctx, pts, color, 0.9, 0.4);
    pts.forEach(([x, y], i) => dot(ctx, x, y, i === pts.length - 1 ? 3.4 : 2.3, color));
  }
  const last = entries.at(-1);
  if (last && last.outcome !== null) {
    dot(ctx, px(s, ua.table[last.outcome] as number), py(s, ub.table[last.outcome] as number), 7, null, last.party === 0 ? COLORS.ochre : COLORS.slate, 1.2);
  }
  // The agreement, once the replay reaches it.
  if (m.result.agreement !== null && shown >= m.result.trace.length) {
    const ax = px(s, ua.table[m.result.agreement] as number);
    const ay = py(s, ub.table[m.result.agreement] as number);
    dot(ctx, ax, ay, 5, COLORS.ink);
    label(ctx, `agreement, round ${m.result.agreementRound}`, ax - 10, ay - 12, { size: 13, align: "right", halo: true });
  }
  axes(ctx, s, [0, 0.25, 0.5, 0.75, 1], [0, 0.25, 0.5, 0.75, 1]);
  variable(ctx, "u", "A", s.box.x + s.box.w / 2, s.box.y + s.box.h + 42, 16);
  ctx.save();
  ctx.translate(18, s.box.y + s.box.h / 2);
  ctx.rotate(-Math.PI / 2);
  variable(ctx, "u", "B", 0, 0, 16);
  ctx.restore();
  // Frontier label beside its upper-left end (the frontier is sorted by u_A, ascending).
  const top = m.analysis.frontier[0];
  if (top) label(ctx, "Pareto frontier", px(s, top.utilities[0] as number) + 10, py(s, top.utilities[1] as number) + 4, { size: 12.5, italic: true, color: COLORS.ink, halo: true });
}

// ------------------------------------------------------------------ Figure 2: the negotiation dance

function drawDance(m: Model, shown: number): void {
  const canvas = $<HTMLCanvasElement>("dance");
  const W = 560;
  const H = 230;
  const ctx = prepare(canvas, W, H);
  const rounds = m.settings.rounds;
  const panels: Array<[number, string, Scale]> = [
    [0, "A", { box: { x: 46, y: 26, w: 210, h: 150 }, x0: 1, x1: rounds, y0: 0, y1: 1 }],
    [1, "B", { box: { x: 330, y: 26, w: 210, h: 150 }, x0: 1, x1: rounds, y0: 0, y1: 1 }],
  ];
  const shownEntries = m.result.trace.slice(0, shown);
  for (const [viewer, name, s] of panels) {
    const table = (m.scenario.utilities[viewer] as Scenario["utilities"][number]).table;
    const xt = [1, Math.round(rounds / 2), rounds];
    axes(ctx, s, xt, [0, 0.5, 1]);
    label(ctx, "valued by ", s.box.x, s.box.y - 10, { size: 13, italic: true });
    ctx.font = "italic 13px 'STIX Two Text', serif";
    const w = ctx.measureText("valued by ").width;
    label(ctx, name, s.box.x + w, s.box.y - 10, { size: 13, color: viewer === 0 ? COLORS.ochre : COLORS.slate });
    label(ctx, "round", s.box.x + s.box.w / 2, s.box.y + s.box.h + 36, { size: 13, italic: true, align: "center" });
    hline(ctx, s.box.x, s.box.x + s.box.w, py(s, (m.scenario.utilities[viewer] as Scenario["utilities"][number]).reservation), COLORS.grey, 0.8, [3, 4]);
    for (const [party, color] of [[0, COLORS.ochre], [1, COLORS.slate]] as const) {
      const pts = shownEntries
        .filter((e) => e.party === party && e.type === "offer")
        .map((e) => [px(s, e.round), py(s, table[e.outcome as number] as number)] as [number, number]);
      path(ctx, pts, color, 1.2, 0.9);
      for (const [x, y] of pts) dot(ctx, x, y, 1.6, color);
    }
    if (m.result.agreement !== null && shown >= m.result.trace.length) {
      dot(ctx, px(s, m.result.agreementRound as number), py(s, table[m.result.agreement] as number), 4.2, COLORS.ink);
    }
  }
}

// ------------------------------------------------------------------ Figure 3: beliefs

function drawBeliefs(m: Model, shown: number): void {
  const canvas = $<HTMLCanvasElement>("beliefs");
  const caption = $("beliefs-caption");
  const W = 560;
  const H = 300;
  const ctx = prepare(canvas, W, H);
  const learnerSeat = ([0, 1] as const).find((p) => strategyInfo(p === 0 ? m.settings.a : m.settings.b).spec.model !== undefined);
  if (learnerSeat === undefined) {
    label(ctx, "Neither agent models its opponent.", W / 2, H / 2 - 8, { size: 15, italic: true, align: "center", color: COLORS.grey });
    label(ctx, "Choose a frequency or Bayesian learner to see what it believes.", W / 2, H / 2 + 14, { size: 13, align: "center", color: COLORS.grey });
    caption.textContent = "No opponent model in this session.";
    return;
  }
  // Replay the session up to the shown turn with fresh agents: the same seed gives the same turns.
  const agents = agentsFor(m);
  runSession({ utilities: m.scenario.utilities, agents, deadlineRounds: m.settings.rounds, seed: m.sessionSeed, stopAfterTurns: shown });
  const other = 1 - learnerSeat;
  const model = (agents[learnerSeat] as BoaAgent).models.get(other);
  if (!model) return;
  const truth = (m.scenario.utilities[other] as Scenario["utilities"][number]).table;
  const estimate = estimateAll(m.scenario.domain, model);
  const r = pearson(estimate, truth);
  const s: Scale = { box: { x: 60, y: 18, w: 230, h: 230 }, x0: 0, x1: 1, y0: 0, y1: 1 };
  const color = learnerSeat === 0 ? COLORS.ochre : COLORS.slate;
  ctx.fillStyle = COLORS.dot;
  for (let o = 0; o < truth.length; o++) ctx.fillRect(px(s, truth[o] as number) - 0.8, py(s, estimate[o] as number) - 0.8, 1.6, 1.6);
  path(ctx, [[px(s, 0), py(s, 0)], [px(s, 1), py(s, 1)]], COLORS.grey, 0.8, 1, [3, 4]);
  axes(ctx, s, [0, 0.5, 1], [0, 0.5, 1]);
  const otherName = other === 0 ? "A" : "B";
  const selfName = learnerSeat === 0 ? "A" : "B";
  variable(ctx, "u", otherName, s.box.x + s.box.w / 2, s.box.y + s.box.h + 40, 15);
  label(ctx, "(real)", s.box.x + s.box.w / 2 + 16, s.box.y + s.box.h + 40, { size: 12.5, italic: true });
  ctx.save();
  ctx.translate(18, s.box.y + s.box.h / 2);
  ctx.rotate(-Math.PI / 2);
  label(ctx, `estimated by ${selfName}`, 0, 0, { size: 13, italic: true, align: "center" });
  ctx.restore();
  // Side notes: correlation and estimated weights against real weights.
  const nx = 330;
  label(ctx, `${strategyInfo(learnerSeat === 0 ? m.settings.a : m.settings.b).label} (${selfName})`, nx, 34, { size: 14, color });
  label(ctx, `after ${model.observations} offers of ${otherName}`, nx, 54, { size: 13, italic: true });
  label(ctx, "Pearson r =", nx, 84, { size: 14 });
  label(ctx, r.toFixed(3), nx + 78, 84, { size: 14 });
  label(ctx, "issue weights", nx, 116, { size: 13, italic: true });
  label(ctx, "estimated", nx + 120, 116, { size: 12, color: COLORS.grey });
  label(ctx, "real", nx + 190, 116, { size: 12, color: COLORS.grey });
  const est = model.weights();
  const real = (m.scenario.utilities[other] as Scenario["utilities"][number]).profile.weights;
  m.scenario.domain.issues.forEach((issue, i) => {
    const y = 138 + i * 20;
    label(ctx, issue.name, nx, y, { size: 13, italic: true });
    label(ctx, (est[i] as number).toFixed(2), nx + 150, y, { size: 13, align: "right" });
    label(ctx, (real[i] as number).toFixed(2), nx + 212, y, { size: 13, align: "right" });
  });
  caption.textContent = `What ${selfName} believes about ${otherName} at the shown turn: each grey dot is one outcome, placed by its real utility for ${otherName} and by ${selfName}'s estimate. Computed by replaying the session to this turn with the same seed.`;
}

// ------------------------------------------------------------------ Margin: metrics and trace

function renderMetrics(m: Model, shown: number): void {
  const done = shown >= m.result.trace.length;
  const mt = m.metrics;
  const rows: Array<[string, string]> = [
    ["outcome", done ? (mt.agreement ? `agreement in round ${mt.round}` : `no agreement (${m.result.endedBy})`) : "in progress"],
    ["u_A, u_B", done ? `${f3(mt.utilities[0] as number)}, ${f3(mt.utilities[1] as number)}` : "—"],
    ["social welfare", done ? f3(mt.socialWelfare) : "—"],
    ["Nash product / max", done ? f3(mt.nashRatio) : "—"],
    ["distance to Pareto", done ? f3(mt.paretoDistance) : "—"],
    ["distance to N", done ? f3(mt.nashDistance) : "—"],
    ["offers made", String(m.result.trace.slice(0, shown).filter((e) => e.type === "offer").length)],
  ];
  const body = $("metrics-body");
  body.replaceChildren(
    ...rows.map(([k, v]) => {
      const tr = document.createElement("tr");
      const th = document.createElement("th");
      th.scope = "row";
      if (k === "u_A, u_B") {
        th.append(sub("u", "A"), ", ", sub("u", "B"));
      } else th.textContent = k;
      const td = document.createElement("td");
      td.textContent = v;
      tr.append(th, td);
      return tr;
    }),
  );
  const a = m.analysis;
  $("domain-facts").textContent =
    `${m.scenario.domain.issues.length} issues, ${m.scenario.domain.size.toLocaleString("en")} outcomes, ` +
    `${a.frontier.length} Pareto-optimal; opposition ${a.opposition.toFixed(3)}; reservation values ` +
    `${(m.scenario.utilities[0] as Scenario["utilities"][number]).reservation.toFixed(2)} and ${(m.scenario.utilities[1] as Scenario["utilities"][number]).reservation.toFixed(2)}.`;
  const last = m.result.trace[shown - 1];
  $("last-move").textContent = last
    ? `Turn ${last.turn + 1}, round ${last.round}: ${last.party === 0 ? "A" : "B"} ${last.type === "offer" ? "offers" : last.type === "accept" ? "accepts" : "ends"}${last.outcome !== null ? ` ⟨${describeOutcome(m.scenario.domain, last.outcome)}⟩` : ""}.`
    : "Before the first offer.";
}

function sub(name: string, s: string): HTMLElement {
  const span = document.createElement("span");
  const i = document.createElement("i");
  i.textContent = name;
  const subEl = document.createElement("sub");
  subEl.textContent = s;
  span.append(i, subEl);
  return span;
}

// ------------------------------------------------------------------ Wiring

let model: Model;
let shown = 0;
let timer: number | null = null;
let pending = false;

function settingsFromForm(): Settings {
  const form = $<HTMLFormElement>("controls");
  const data = new FormData(form);
  return {
    seed: clampInt(data.get("seed"), LIMITS.seed, DEFAULTS.seed),
    issues: clampInt(data.get("issues"), LIMITS.issues, DEFAULTS.issues),
    values: clampInt(data.get("values"), LIMITS.values, DEFAULTS.values),
    rho: clampFloat(data.get("rho"), LIMITS.rho, DEFAULTS.rho),
    rounds: clampInt(data.get("rounds"), LIMITS.rounds, DEFAULTS.rounds),
    a: (IDS as readonly string[]).includes(String(data.get("a"))) ? (String(data.get("a")) as StrategyId) : DEFAULTS.a,
    b: (IDS as readonly string[]).includes(String(data.get("b"))) ? (String(data.get("b")) as StrategyId) : DEFAULTS.b,
    turn: null,
  };
}

function fillForm(s: Settings): void {
  const set = (name: string, v: string): void => {
    const el = document.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${name}"]`);
    if (el) el.value = v;
  };
  set("seed", String(s.seed));
  set("issues", String(s.issues));
  set("values", String(s.values));
  set("rho", String(s.rho));
  set("rounds", String(s.rounds));
  set("a", s.a);
  set("b", s.b);
  $("rho-value").textContent = s.rho.toFixed(2);
}

function draw(): void {
  pending = false;
  drawSpace(model, shown);
  drawDance(model, shown);
  drawBeliefs(model, shown);
  renderMetrics(model, shown);
  const scrub = $<HTMLInputElement>("scrub");
  scrub.max = String(model.result.trace.length);
  scrub.value = String(shown);
  $("turn-label").textContent = `${shown} of ${model.result.trace.length} moves`;
  $("space-caption").textContent =
    `Outcome space of a generated domain (seed ${model.settings.seed}, conflict ρ = ${model.settings.rho.toFixed(2)}): ` +
    `each grey dot is one possible agreement, placed by its utility to A and to B. ` +
    `Ochre: offers of A (${strategyInfo(model.settings.a).label}); slate: offers of B (${strategyInfo(model.settings.b).label}); ` +
    `black: the Pareto frontier and the agreement; N: the Nash bargaining solution; d: the disagreement point.`;
  writeHash({ ...model.settings, turn: shown >= model.result.trace.length ? null : shown });
}

function schedule(): void {
  if (!pending) {
    pending = true;
    requestAnimationFrame(draw);
  }
}

function stop(): void {
  if (timer !== null) window.clearInterval(timer);
  timer = null;
  $("play").textContent = "Play";
}

function play(): void {
  if (timer !== null) return stop();
  if (shown >= model.result.trace.length) shown = 0;
  $("play").textContent = "Pause";
  timer = window.setInterval(() => {
    shown = Math.min(model.result.trace.length, shown + 1);
    schedule();
    if (shown >= model.result.trace.length) stop();
  }, 70);
}

function load(s: Settings): void {
  stop();
  model = compute(s);
  shown = s.turn === null ? model.result.trace.length : Math.min(s.turn, model.result.trace.length);
  fillForm(s);
  schedule();
}

function init(): void {
  for (const id of ["a", "b"]) {
    const select = document.querySelector<HTMLSelectElement>(`select[name="${id}"]`);
    if (!select) continue;
    select.replaceChildren(
      ...STRATEGIES.map((st) => {
        const o = document.createElement("option");
        o.value = st.id;
        o.textContent = st.label;
        o.title = st.summary;
        return o;
      }),
    );
  }
  const form = $<HTMLFormElement>("controls");
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    load(settingsFromForm());
  });
  form.addEventListener("change", () => load(settingsFromForm()));
  $<HTMLInputElement>("rho").addEventListener("input", (e) => {
    $("rho-value").textContent = Number((e.target as HTMLInputElement).value).toFixed(2);
  });
  $("another").addEventListener("click", () => load({ ...settingsFromForm(), seed: (settingsFromForm().seed + 1) % (LIMITS.seed[1] + 1) }));
  $("play").addEventListener("click", play);
  $("back").addEventListener("click", () => {
    stop();
    shown = Math.max(0, shown - 1);
    schedule();
  });
  $("forward").addEventListener("click", () => {
    stop();
    shown = Math.min(model.result.trace.length, shown + 1);
    schedule();
  });
  $<HTMLInputElement>("scrub").addEventListener("input", (e) => {
    stop();
    shown = Number((e.target as HTMLInputElement).value);
    schedule();
  });
  document.addEventListener("keydown", (e) => {
    const target = e.target as HTMLElement;
    if (target.closest("input, select, textarea")) return;
    if (e.key === "ArrowLeft") $("back").click();
    else if (e.key === "ArrowRight") $("forward").click();
    else if (e.key === " ") {
      e.preventDefault();
      play();
    }
  });
  window.addEventListener("hashchange", () => {
    const s = readHash();
    if (JSON.stringify({ ...s, turn: null }) !== JSON.stringify({ ...model.settings, turn: null }) || (s.turn ?? model.result.trace.length) !== shown) load(s);
  });
  load(readHash());
  document.documentElement.dataset.ready = "true";
}

// Load the bundled fonts first, so that the canvases are drawn with them and not with a fallback.
void Promise.all([
  document.fonts.load("15px 'STIX Two Text'"),
  document.fonts.load("italic 15px 'STIX Two Text'"),
]).then(init, init);
