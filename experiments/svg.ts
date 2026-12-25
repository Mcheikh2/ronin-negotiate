/**
 * A few helpers to draw textbook-style figures as SVG strings: white ground, black axes and serif
 * text, two series colours (ochre and slate) and black for references. Pure functions; no DOM.
 */
export const INK = "#111111";
export const OCHRE = "#b07a1e";
export const SLATE = "#4f6272";
export const GREY = "#8c8c8c";
export const FONT = "'STIX Two Text', 'Times New Roman', Times, serif";

export function esc(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function num(x: number): string {
  return Number.isFinite(x) ? String(Math.round(x * 100) / 100) : "0";
}

export interface Frame {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
}

export const sx = (f: Frame, v: number): number => f.x + ((v - f.x0) / (f.x1 - f.x0)) * f.w;
export const sy = (f: Frame, v: number): number => f.y + f.h - ((v - f.y0) / (f.y1 - f.y0)) * f.h;

export function text(x: number, y: number, content: string, opts: { size?: number; anchor?: "start" | "middle" | "end"; italic?: boolean; fill?: string; rotate?: number; weight?: number; halo?: boolean } = {}): string {
  const size = opts.size ?? 13;
  const rotate = opts.rotate ? ` transform="rotate(${opts.rotate} ${num(x)} ${num(y)})"` : "";
  // A white outline painted under the glyphs keeps a label readable where it crosses a line.
  const halo = opts.halo ? ' stroke="#ffffff" stroke-width="3" stroke-linejoin="round" paint-order="stroke"' : "";
  return `<text x="${num(x)}" y="${num(y)}" font-size="${size}" text-anchor="${opts.anchor ?? "start"}"${opts.italic ? ' font-style="italic"' : ""}${opts.weight ? ` font-weight="${opts.weight}"` : ""} fill="${opts.fill ?? INK}"${halo}${rotate}>${esc(content)}</text>`;
}

export function line(x1: number, y1: number, x2: number, y2: number, stroke = INK, width = 1, dash?: string): string {
  return `<line x1="${num(x1)}" y1="${num(y1)}" x2="${num(x2)}" y2="${num(y2)}" stroke="${stroke}" stroke-width="${width}"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`;
}

export function circle(x: number, y: number, r: number, fill: string, stroke = "none", width = 1): string {
  return `<circle cx="${num(x)}" cy="${num(y)}" r="${num(r)}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`;
}

export function polyline(points: ReadonlyArray<readonly [number, number]>, stroke: string, width = 1.4, dash?: string): string {
  const pts = points.map(([x, y]) => `${num(x)},${num(y)}`).join(" ");
  return `<polyline points="${pts}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`;
}

export interface AxisOptions {
  readonly xTicks: readonly number[];
  readonly yTicks: readonly number[];
  readonly xLabel?: string;
  readonly yLabel?: string;
  readonly title?: string;
  readonly xFormat?: (v: number) => string;
  readonly yFormat?: (v: number) => string;
}

const fmt = (v: number): string => (Math.abs(v) < 1e-12 ? "0" : String(Math.round(v * 1000) / 1000));

/** Open axes (left and bottom), outward ticks, labels in italic as in a textbook figure. */
export function axes(f: Frame, o: AxisOptions): string {
  const parts: string[] = [];
  parts.push(line(f.x, f.y + f.h, f.x + f.w, f.y + f.h));
  parts.push(line(f.x, f.y, f.x, f.y + f.h));
  for (const t of o.xTicks) {
    const x = sx(f, t);
    parts.push(line(x, f.y + f.h, x, f.y + f.h + 4));
    parts.push(text(x, f.y + f.h + 17, (o.xFormat ?? fmt)(t), { size: 11.5, anchor: "middle" }));
  }
  for (const t of o.yTicks) {
    const y = sy(f, t);
    parts.push(line(f.x - 4, y, f.x, y));
    parts.push(text(f.x - 7, y + 4, (o.yFormat ?? fmt)(t), { size: 11.5, anchor: "end" }));
  }
  if (o.xLabel) parts.push(text(f.x + f.w / 2, f.y + f.h + 36, o.xLabel, { size: 13, anchor: "middle", italic: true }));
  if (o.yLabel) parts.push(text(f.x - 42, f.y + f.h / 2, o.yLabel, { size: 13, anchor: "middle", italic: true, rotate: -90 }));
  if (o.title) parts.push(text(f.x, f.y - 10, o.title, { size: 13.5 }));
  return parts.join("\n");
}

export function svgDocument(width: number, height: number, body: string, label: string): string {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="${FONT}" role="img" aria-label="${esc(label)}">`,
    `<rect x="0" y="0" width="${width}" height="${height}" fill="#ffffff"/>`,
    body,
    "</svg>",
    "",
  ].join("\n");
}
