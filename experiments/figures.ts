/**
 * The figures of docs/RESULTS.md, drawn from the measured data as SVG.
 */
import type { EntrantSummary, Stat } from "../src/index.ts";
import type { AccuracyPoint } from "./probe.ts";
import { type Frame, GREY, INK, OCHRE, SLATE, axes, circle, line, num, polyline, svgDocument, sx, sy, text } from "./svg.ts";

const ticks = (a: number, b: number, step: number): number[] => {
  const out: number[] = [];
  for (let v = a; v <= b + 1e-9; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
};

const errorBar = (f: Frame, x: Stat, y: number, horizontal: boolean): string => {
  if (!Number.isFinite(x.ci95)) return "";
  return horizontal
    ? line(sx(f, x.mean - x.ci95), y, sx(f, x.mean + x.ci95), y, INK, 1)
    : line(y, sy(f, x.mean - x.ci95), y, sy(f, x.mean + x.ci95), INK, 1);
};

/** Figure 1: each strategy's mean utility against its opponents' mean utility (E1), with a detail of the densest cluster. */
export function figEntrants(summary: readonly EntrantSummary[], caption: string): string {
  const W = 780;
  const H = 500;
  const values = summary.flatMap((s) => [s.ownUtility.mean, s.othersUtility.mean]);
  const lo = Math.floor(Math.min(...values) * 20) / 20 - 0.05;
  const hi = Math.ceil(Math.max(...values) * 20) / 20 + 0.05;
  const f: Frame = { x: 80, y: 40, w: 360, h: 360, x0: lo, x1: hi, y0: lo, y1: hi };
  const parts: string[] = [axes(f, { xTicks: ticks(lo, hi, 0.05), yTicks: ticks(lo, hi, 0.05), xLabel: "mean utility of the strategy", yLabel: "mean utility of its opponents" })];
  parts.push(line(sx(f, lo), sy(f, lo), sx(f, hi), sy(f, hi), GREY, 0.8, "3 4"));
  parts.push(text(sx(f, hi) - 30, sy(f, hi) + 4, "equal split", { size: 11, anchor: "end", italic: true, fill: GREY }));

  // The densest group of points within 0.015 of each other in both coordinates gets a detail panel.
  const near = (a: EntrantSummary, b: EntrantSummary): boolean =>
    Math.abs(a.ownUtility.mean - b.ownUtility.mean) < 0.015 && Math.abs(a.othersUtility.mean - b.othersUtility.mean) < 0.015;
  let cluster: EntrantSummary[] = [];
  for (const a of summary) {
    const group = summary.filter((b) => near(a, b));
    if (group.length > cluster.length) cluster = group;
  }
  if (cluster.length < 3) cluster = [];
  const inCluster = new Set(cluster.map((c) => c.id));

  const point = (fr: Frame, s: EntrantSummary, labelled: boolean, placed: Array<[number, number]>, bars = true): void => {
    const x = sx(fr, s.ownUtility.mean);
    const y = sy(fr, s.othersUtility.mean);
    if (bars) {
      parts.push(errorBar(fr, s.ownUtility, y, true));
      parts.push(line(x, sy(fr, s.othersUtility.mean - s.othersUtility.ci95), x, sy(fr, s.othersUtility.mean + s.othersUtility.ci95), INK, 1));
    }
    const reference = s.id === "oracle";
    parts.push(circle(x, y, 3.6, reference ? "#ffffff" : INK, INK, 1.2));
    if (!labelled) return;
    const lx = bars ? Math.max(x + 8, sx(fr, s.ownUtility.mean + (Number.isFinite(s.ownUtility.ci95) ? s.ownUtility.ci95 : 0)) + 5) : x + 8;
    const ly0 = bars ? y - 5 : y + 4;
    let ly = ly0;
    while (placed.some(([px, py]) => Math.abs(px - lx) < 110 && Math.abs(py - ly) < 14)) ly += 14;
    placed.push([lx, ly]);
    // A label pushed away from its point gets a fine leader line back to it.
    if (ly !== ly0) parts.push(line(x + 3, y + 2, lx - 2, ly - 4, GREY, 0.6));
    parts.push(text(lx, ly, s.label, { size: 12, italic: reference, halo: true }));
  };

  const placedMain: Array<[number, number]> = [];
  for (const s of summary) point(f, s, !inCluster.has(s.id), placedMain);

  if (cluster.length > 0) {
    const cx = cluster.map((c) => c.ownUtility.mean);
    const cy = cluster.map((c) => c.othersUtility.mean);
    const pad = 0.012;
    const bx0 = Math.min(...cx) - pad;
    const bx1 = Math.max(...cx) + pad;
    const by0 = Math.min(...cy) - pad;
    const by1 = Math.max(...cy) + pad;
    // Box around the cluster in the main panel.
    parts.push(`<rect x="${num(sx(f, bx0))}" y="${num(sy(f, by1))}" width="${num(sx(f, bx1) - sx(f, bx0))}" height="${num(sy(f, by0) - sy(f, by1))}" fill="none" stroke="${GREY}" stroke-width="0.8" stroke-dasharray="2 2"/>`);
    const span = Math.max(bx1 - bx0, by1 - by0);
    const midX = (bx0 + bx1) / 2;
    const midY = (by0 + by1) / 2;
    const d: Frame = { x: 520, y: 150, w: 200, h: 200, x0: midX - span / 2, x1: midX + span / 2, y0: midY - span / 2, y1: midY + span / 2 };
    const step = [0.002, 0.005, 0.01, 0.02].find((st) => span / st <= 5) ?? 0.05;
    const first = (v: number): number => Math.ceil(v / step - 1e-9) * step;
    parts.push(axes(d, { xTicks: ticks(first(d.x0), d.x1, step), yTicks: ticks(first(d.y0), d.y1, step), title: "detail of the dashed box" }));
    parts.push(line(sx(f, bx1), sy(f, by1), d.x, d.y, GREY, 0.6, "2 2"));
    const placedDetail: Array<[number, number]> = [];
    for (const s of cluster) point(d, s, true, placedDetail, false);
    const widths = cluster.flatMap((c) => [c.ownUtility.ci95, c.othersUtility.ci95]).filter(Number.isFinite);
    parts.push(text(d.x, d.y + d.h + 40, `Their 95 % intervals (± ${Math.min(...widths).toFixed(3)} to ${Math.max(...widths).toFixed(3)})`, { size: 11, fill: GREY }));
    parts.push(text(d.x, d.y + d.h + 54, "are wider than this box and overlap.", { size: 11, fill: GREY }));
  }
  parts.push(text(40, H - 34, caption, { size: 12, italic: true }));
  parts.push(text(40, H - 16, "Bars are 95 % intervals (1.96 standard errors). Open circle: the oracle, a reference that knows its opponent's utility.", { size: 11.5, fill: GREY }));
  return svgDocument(W, H, parts.join("\n"), caption);
}

export interface ModelRow {
  readonly selection: string;
  readonly label: string;
  readonly nashRatio: Stat;
  readonly paretoDistance: Stat;
}

/** Figure 2: bid selection against Nash ratio and distance to the Pareto frontier (E2, band 0.05). */
export function figModels(rows: readonly ModelRow[], caption: string): string {
  const W = 720;
  const H = 300;
  const n = rows.length;
  const nashVals = rows.flatMap((r) => [r.nashRatio.mean - r.nashRatio.ci95, r.nashRatio.mean + r.nashRatio.ci95]);
  const pdVals = rows.flatMap((r) => [r.paretoDistance.mean - r.paretoDistance.ci95, r.paretoDistance.mean + r.paretoDistance.ci95]);
  const nLo = Math.floor(Math.min(...nashVals) * 50) / 50;
  const nHi = Math.ceil(Math.max(...nashVals) * 50) / 50;
  const pHi = Math.ceil(Math.max(...pdVals) * 200) / 200;
  const rowY = (i: number, f: Frame): number => f.y + ((i + 0.5) / n) * f.h;
  const left: Frame = { x: 170, y: 40, w: 230, h: 180, x0: nLo, x1: nHi, y0: 0, y1: 1 };
  const right: Frame = { x: 465, y: 40, w: 230, h: 180, x0: 0, x1: pHi, y0: 0, y1: 1 };
  const parts: string[] = [];
  for (const [f, label, key, step] of [
    [left, "Nash product / maximum (higher is better)", "nashRatio", (nHi - nLo) / 4],
    [right, "distance to Pareto frontier (lower is better)", "paretoDistance", pHi / 4],
  ] as const) {
    parts.push(line(f.x, f.y + f.h, f.x + f.w, f.y + f.h));
    for (const t of ticks(f.x0, f.x1, step)) {
      parts.push(line(sx(f, t), f.y + f.h, sx(f, t), f.y + f.h + 4));
      parts.push(text(sx(f, t), f.y + f.h + 17, String(Math.round(t * 1000) / 1000), { size: 11.5, anchor: "middle" }));
    }
    parts.push(text(f.x + f.w / 2, f.y + f.h + 38, label, { size: 12.5, anchor: "middle", italic: true }));
    rows.forEach((r, i) => {
      const s = r[key];
      const y = rowY(i, f);
      parts.push(line(f.x, y, f.x + f.w, y, "#e4e4e4", 0.8));
      parts.push(errorBar(f, s, y, true));
      parts.push(circle(sx(f, s.mean), y, 3.6, r.selection === "oracle" ? "#ffffff" : INK, INK, 1.2));
    });
  }
  rows.forEach((r, i) => parts.push(text(left.x - 12, rowY(i, left) + 4, r.label, { size: 12.5, anchor: "end", italic: r.selection === "oracle" })));
  parts.push(text(20, H - 14, caption, { size: 12, italic: true }));
  return svgDocument(W, H, parts.join("\n"), caption);
}

/** Figure 3: model accuracy over time against each opponent (E3). */
export function figAccuracy(data: Readonly<Record<string, readonly AccuracyPoint[]>>, labels: Readonly<Record<string, string>>, caption: string): string {
  const keys = Object.keys(data);
  const W = 800;
  const H = 300;
  const pw = 150;
  const parts: string[] = [];
  keys.forEach((key, i) => {
    const f: Frame = { x: 70 + i * (pw + 30), y: 46, w: pw, h: 160, x0: 0, x1: 1, y0: -0.2, y1: 1 };
    parts.push(axes(f, { xTicks: [0, 0.5, 1], yTicks: i === 0 ? [0, 0.5, 1] : [], xLabel: "time", title: `against ${labels[key] ?? key}` }));
    if (i !== 0) for (const t of [0, 0.5, 1]) parts.push(line(f.x - 4, sy(f, t), f.x, sy(f, t)));
    parts.push(line(f.x, sy(f, 0), f.x + f.w, sy(f, 0), "#d6d6d6", 0.8));
    const pts = data[key] as readonly AccuracyPoint[];
    for (const [series, colour, dash] of [["frequency", OCHRE, undefined], ["bayesian", SLATE, "5 3"]] as const) {
      const xy = pts.filter((p) => p[series].n > 0).map((p) => [sx(f, p.t), sy(f, p[series].mean)] as [number, number]);
      parts.push(polyline(xy, colour, 1.6, dash));
      for (const [x, y] of xy) parts.push(circle(x, y, 1.8, colour));
    }
  });
  parts.push(text(25, 126, "Pearson r", { size: 13, anchor: "middle", italic: true, rotate: -90 }));
  parts.push(line(70, H - 44, 96, H - 44, OCHRE, 1.6));
  parts.push(text(102, H - 40, "frequency model", { size: 12 }));
  parts.push(line(230, H - 44, 256, H - 44, SLATE, 1.6, "5 3"));
  parts.push(text(262, H - 40, "Bayesian model", { size: 12 }));
  parts.push(text(20, H - 14, caption, { size: 12, italic: true }));
  return svgDocument(W, H, parts.join("\n"), caption);
}

export interface OppositionRow {
  readonly label: string;
  readonly scenarios: number;
  readonly centre: number;
  readonly agreementRate: number;
  readonly nashRatio: Stat;
  readonly round: Stat;
}

/** Figure 4: outcomes against the domain's opposition (E5). */
export function figOpposition(rows: readonly OppositionRow[], caption: string): string {
  const W = 720;
  const H = 300;
  const parts: string[] = [];
  const xs = rows.map((r) => r.centre);
  const x0 = Math.max(0, Math.floor((Math.min(...xs) - 0.05) * 10) / 10);
  const x1 = Math.ceil((Math.max(...xs) + 0.05) * 10) / 10;
  const a: Frame = { x: 70, y: 40, w: 260, h: 170, x0, x1, y0: 0, y1: 1 };
  const b: Frame = { x: 420, y: 40, w: 260, h: 170, x0, x1, y0: 0, y1: 1 };
  parts.push(axes(a, { xTicks: ticks(x0, x1, 0.1), yTicks: [0, 0.25, 0.5, 0.75, 1], xLabel: "opposition", title: "agreement rate (black), Nash ratio (ochre)" }));
  parts.push(polyline(rows.map((r) => [sx(a, r.centre), sy(a, r.agreementRate)] as [number, number]), INK, 1.4));
  for (const r of rows) parts.push(circle(sx(a, r.centre), sy(a, r.agreementRate), 3, INK));
  parts.push(polyline(rows.map((r) => [sx(a, r.centre), sy(a, r.nashRatio.mean)] as [number, number]), OCHRE, 1.4, "5 3"));
  for (const r of rows) parts.push(circle(sx(a, r.centre), sy(a, r.nashRatio.mean), 3, OCHRE));
  // Scenarios per bin, so that a bin of one or two scenarios is not over-read.
  for (const r of rows) parts.push(text(sx(a, r.centre), sy(a, 0) - 6, String(r.scenarios), { size: 10.5, anchor: "middle", fill: GREY }));
  parts.push(text(a.x + 4, sy(a, 0) - 20, "scenarios per bin:", { size: 10.5, fill: GREY }));
  const rounds = rows.map((r) => r.round.mean).filter(Number.isFinite);
  const rMax = Math.ceil(Math.max(...rounds, 1) / 20) * 20;
  const b2: Frame = { ...b, y1: rMax };
  parts.push(axes(b2, { xTicks: ticks(x0, x1, 0.1), yTicks: ticks(0, rMax, rMax / 4), xLabel: "opposition", title: "mean round of agreement (slate)" }));
  parts.push(polyline(rows.filter((r) => r.round.n > 0).map((r) => [sx(b2, r.centre), sy(b2, r.round.mean)] as [number, number]), SLATE, 1.4));
  for (const r of rows) if (r.round.n > 0) parts.push(circle(sx(b2, r.centre), sy(b2, r.round.mean), 3, SLATE));
  parts.push(text(20, H - 14, caption, { size: 12, italic: true }));
  return svgDocument(W, H, parts.join("\n"), caption);
}
