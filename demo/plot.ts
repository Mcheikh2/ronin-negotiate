/**
 * Canvas drawing for the demo's figures, in the manner of a game-theory textbook: white ground,
 * black hairline axes, serif labels, fine grey dots, ochre and slate for the two agents and black
 * for agreements.
 */
export const COLORS = {
  ink: "#111111",
  grey: "#8c8c8c",
  rule: "#d9d9d9",
  dot: "#b3b3b3",
  ochre: "#b07a1e",
  slate: "#4f6272",
  paper: "#ffffff",
} as const;

export const SERIF = "'STIX Two Text', 'Times New Roman', serif";

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface Scale {
  readonly box: Box;
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
}

export const px = (s: Scale, v: number): number => s.box.x + ((v - s.x0) / (s.x1 - s.x0)) * s.box.w;
export const py = (s: Scale, v: number): number => s.box.y + s.box.h - ((v - s.y0) / (s.y1 - s.y0)) * s.box.h;

/**
 * Sizes a canvas for the device pixel ratio and returns a context drawing in CSS pixels. Only the
 * CSS width is set: the stylesheet's `height: auto` keeps the aspect ratio when `max-width: 100%`
 * narrows a figure on a small screen (an inline height squashed the plots below about 650 px; found
 * in review).
 */
export function prepare(canvas: HTMLCanvasElement, width: number, height: number): CanvasRenderingContext2D {
  const ratio = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  canvas.style.width = `${width}px`;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("this browser has no 2D canvas");
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.fillStyle = COLORS.paper;
  ctx.fillRect(0, 0, width, height);
  ctx.textBaseline = "alphabetic";
  return ctx;
}

export function font(size: number, italic = false): string {
  return `${italic ? "italic " : ""}${size}px ${SERIF}`;
}

export function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, opts: { size?: number; italic?: boolean; align?: CanvasTextAlign; color?: string; halo?: boolean } = {}): void {
  ctx.font = font(opts.size ?? 13, opts.italic ?? false);
  ctx.textAlign = opts.align ?? "left";
  if (opts.halo) {
    ctx.lineWidth = 4;
    ctx.strokeStyle = COLORS.paper;
    ctx.lineJoin = "round";
    ctx.strokeText(text, x, y);
  }
  ctx.fillStyle = opts.color ?? COLORS.ink;
  ctx.fillText(text, x, y);
}

/** An italic variable with a roman subscript, such as u with subscript A. */
export function variable(ctx: CanvasRenderingContext2D, name: string, sub: string, x: number, y: number, size = 15, align: "left" | "center" = "center", color: string = COLORS.ink): void {
  ctx.font = font(size, true);
  const w1 = ctx.measureText(name).width;
  ctx.font = font(size * 0.72);
  const w2 = ctx.measureText(sub).width;
  const start = align === "center" ? x - (w1 + w2 + 1) / 2 : x;
  label(ctx, name, start, y, { size, italic: true, color });
  label(ctx, sub, start + w1 + 1, y + size * 0.28, { size: size * 0.72, color });
}

export function hline(ctx: CanvasRenderingContext2D, x1: number, x2: number, y: number, color: string = COLORS.ink, width = 1, dash: number[] = []): void {
  ctx.beginPath();
  ctx.setLineDash(dash);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.moveTo(x1, Math.round(y) + 0.5);
  ctx.lineTo(x2, Math.round(y) + 0.5);
  ctx.stroke();
  ctx.setLineDash([]);
}

export function vline(ctx: CanvasRenderingContext2D, x: number, y1: number, y2: number, color: string = COLORS.ink, width = 1, dash: number[] = []): void {
  ctx.beginPath();
  ctx.setLineDash(dash);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.moveTo(Math.round(x) + 0.5, y1);
  ctx.lineTo(Math.round(x) + 0.5, y2);
  ctx.stroke();
  ctx.setLineDash([]);
}

/** Open left and bottom axes with outward ticks. */
export function axes(ctx: CanvasRenderingContext2D, s: Scale, xTicks: readonly number[], yTicks: readonly number[], fmt: (v: number) => string = (v) => String(v)): void {
  const { x, y, w, h } = s.box;
  hline(ctx, x, x + w, y + h);
  vline(ctx, x, y, y + h);
  for (const t of xTicks) {
    const X = px(s, t);
    vline(ctx, X, y + h, y + h + 4);
    label(ctx, fmt(t), X, y + h + 17, { size: 12, align: "center" });
  }
  for (const t of yTicks) {
    const Y = py(s, t);
    hline(ctx, x - 4, x, Y);
    label(ctx, fmt(t), x - 8, Y + 4, { size: 12, align: "right" });
  }
}

export function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string | null, stroke: string | null = null, width = 1): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}

export function path(ctx: CanvasRenderingContext2D, points: ReadonlyArray<readonly [number, number]>, color: string, width = 1, alpha = 1, dash: number[] = []): void {
  if (points.length < 2) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.setLineDash(dash);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = "round";
  const [first, ...rest] = points;
  ctx.moveTo((first as readonly [number, number])[0], (first as readonly [number, number])[1]);
  for (const [x, y] of rest) ctx.lineTo(x, y);
  ctx.stroke();
  ctx.restore();
}
