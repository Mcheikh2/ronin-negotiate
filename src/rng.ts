/**
 * Seeded pseudo-random numbers. Every random choice in the library goes through an `Rng`
 * made from a seed, so the same seed always gives the same negotiation, tournament and figure.
 *
 * The generator is sfc32 (Chris Doty-Humphrey's small fast counting generator, public domain),
 * seeded through a 32-bit hash. It uses only integer operations (`Math.imul`, shifts), so its
 * sequence is identical in every JavaScript engine.
 */

/** A seed: a number (its 32-bit integer part is used) or any string. */
export type Seed = number | string;

export interface Rng {
  /** A float in [0, 1). */
  next(): number;
  /** An integer in [0, n). `n` must be a positive integer. */
  int(n: number): number;
  /** A float in [min, max). */
  range(min: number, max: number): number;
  /** An exponential variate with rate 1 (used for flat Dirichlet draws). */
  exponential(): number;
  /** A standard normal variate (Box–Muller, no caching, so it is stateless between calls). */
  normal(): number;
  /** Fisher–Yates shuffle in place; returns the same array. */
  shuffle<T>(items: T[]): T[];
  /** One element chosen uniformly. Throws on an empty array. */
  pick<T>(items: readonly T[]): T;
}

/** MurmurHash3's 32-bit finaliser: spreads every input bit over the whole word. */
function fmix32(h: number): number {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** FNV-1a over UTF-16 code units, finished with fmix32. */
function hashString(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return fmix32(h);
}

/** Turns any seed into an unsigned 32-bit integer. */
export function seedToInt(seed: Seed): number {
  if (typeof seed === "string") return hashString(seed);
  if (!Number.isFinite(seed)) throw new RangeError(`seed must be finite, got ${seed}`);
  // Mix the high and low halves so seeds above 2^32 still differ.
  const low = Math.trunc(seed) >>> 0;
  const high = Math.trunc(seed / 4294967296) >>> 0;
  return fmix32(low ^ fmix32(high + 0x9e3779b9));
}

/**
 * Derives an independent child seed from a parent seed and a path of labels, e.g.
 * `deriveSeed(7, "scenario", 3)`. Used to give every scenario, session and agent its own stream.
 */
export function deriveSeed(seed: Seed, ...path: Array<string | number>): number {
  let h = seedToInt(seed);
  for (const part of path) {
    const p = typeof part === "number" ? seedToInt(part) : hashString(part);
    h = fmix32((h ^ (p + 0x9e3779b9 + (h << 6) + (h >>> 2))) >>> 0);
  }
  return h;
}

/** Creates a generator. Two generators made from the same seed produce the same sequence. */
export function createRng(seed: Seed): Rng {
  const s = seedToInt(seed);
  // splitmix32 expands the seed into sfc32's four state words.
  let sm = s;
  const split = (): number => {
    sm = (sm + 0x9e3779b9) >>> 0;
    return fmix32(sm);
  };
  let a = split();
  let b = split();
  let c = split();
  let d = split();
  const nextU32 = (): number => {
    const t = (((a + b) >>> 0) + d) >>> 0;
    d = (d + 1) >>> 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) >>> 0;
    c = ((c << 21) | (c >>> 11)) >>> 0;
    c = (c + t) >>> 0;
    return t;
  };
  // Discard the first outputs, as the sfc32 author recommends.
  for (let i = 0; i < 12; i++) nextU32();

  const next = (): number => nextU32() / 4294967296;
  const rng: Rng = {
    next,
    int(n: number): number {
      if (!Number.isInteger(n) || n <= 0) throw new RangeError(`int(n) needs a positive integer, got ${n}`);
      return Math.floor(next() * n);
    },
    range(min: number, max: number): number {
      return min + (max - min) * next();
    },
    exponential(): number {
      // 1 - next() is in (0, 1], so the log is finite.
      return -Math.log(1 - next());
    },
    normal(): number {
      const u1 = 1 - next();
      const u2 = next();
      return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    },
    shuffle<T>(items: T[]): T[] {
      for (let i = items.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        const tmp = items[i] as T;
        items[i] = items[j] as T;
        items[j] = tmp;
      }
      return items;
    },
    pick<T>(items: readonly T[]): T {
      if (items.length === 0) throw new RangeError("pick() from an empty array");
      return items[Math.floor(next() * items.length)] as T;
    },
  };
  return rng;
}
