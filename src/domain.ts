/**
 * Multi-issue negotiation domains. An outcome assigns one value to every issue; the outcome
 * space is the Cartesian product of the issues' values. Outcomes are numbered 0 … size − 1 in
 * mixed radix (issue 0 is the most significant digit), so the library can keep per-outcome
 * data in typed arrays.
 */

/** One negotiable issue with a finite list of values. */
export interface Issue {
  readonly name: string;
  readonly values: readonly string[];
}

/** An outcome is identified by its index in the domain's outcome space. */
export type Outcome = number;

export interface Domain {
  readonly name: string;
  readonly issues: readonly Issue[];
  /** Number of outcomes, the product of the issues' value counts. */
  readonly size: number;
  /** Value count per issue. */
  readonly radices: readonly number[];
  /** Place value of each issue's digit in the outcome index. */
  readonly strides: readonly number[];
}

/** The largest outcome space the library will enumerate unless a caller raises the limit. */
export const DEFAULT_MAX_OUTCOMES = 100_000;

export interface DomainOptions {
  /** Refuse domains with more outcomes than this (default 100,000). */
  readonly maxOutcomes?: number;
}

/** Builds a domain after checking that every issue has at least two distinct values. */
export function createDomain(name: string, issues: readonly Issue[], options: DomainOptions = {}): Domain {
  const maxOutcomes = options.maxOutcomes ?? DEFAULT_MAX_OUTCOMES;
  if (issues.length === 0) throw new RangeError("a domain needs at least one issue");
  const names = new Set<string>();
  for (const issue of issues) {
    if (issue.name.length === 0) throw new RangeError("issue names must not be empty");
    if (names.has(issue.name)) throw new RangeError(`duplicate issue name "${issue.name}"`);
    names.add(issue.name);
    if (issue.values.length < 2) throw new RangeError(`issue "${issue.name}" needs at least two values`);
    if (new Set(issue.values).size !== issue.values.length) {
      throw new RangeError(`issue "${issue.name}" has duplicate values`);
    }
  }
  const radices = issues.map((i) => i.values.length);
  let size = 1;
  for (const r of radices) {
    size *= r;
    if (size > maxOutcomes) {
      throw new RangeError(`domain "${name}" has more than ${maxOutcomes} outcomes; raise maxOutcomes to allow it`);
    }
  }
  const strides = new Array<number>(radices.length);
  let stride = 1;
  for (let i = radices.length - 1; i >= 0; i--) {
    strides[i] = stride;
    stride *= radices[i] as number;
  }
  return Object.freeze({
    name,
    issues: Object.freeze(issues.map((i) => Object.freeze({ name: i.name, values: Object.freeze([...i.values]) }))),
    size,
    radices: Object.freeze(radices),
    strides: Object.freeze(strides),
  });
}

/** The value index that `outcome` assigns to issue `issue`. */
export function valueOf(domain: Domain, outcome: Outcome, issue: number): number {
  return Math.floor(outcome / (domain.strides[issue] as number)) % (domain.radices[issue] as number);
}

/** All value indices of an outcome, one per issue. */
export function decodeOutcome(domain: Domain, outcome: Outcome): number[] {
  assertOutcome(domain, outcome);
  return domain.radices.map((_, i) => valueOf(domain, outcome, i));
}

/** The outcome that assigns value index `values[i]` to issue i. */
export function encodeOutcome(domain: Domain, values: readonly number[]): Outcome {
  if (values.length !== domain.radices.length) {
    throw new RangeError(`expected ${domain.radices.length} values, got ${values.length}`);
  }
  let outcome = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i] as number;
    if (!Number.isInteger(v) || v < 0 || v >= (domain.radices[i] as number)) {
      throw new RangeError(`value index ${v} out of range for issue "${domain.issues[i]?.name}"`);
    }
    outcome += v * (domain.strides[i] as number);
  }
  return outcome;
}

/** True when `outcome` is an integer index inside the domain. */
export function isOutcome(domain: Domain, outcome: unknown): outcome is Outcome {
  return typeof outcome === "number" && Number.isInteger(outcome) && outcome >= 0 && outcome < domain.size;
}

export function assertOutcome(domain: Domain, outcome: unknown): asserts outcome is Outcome {
  if (!isOutcome(domain, outcome)) throw new RangeError(`not an outcome of domain "${domain.name}": ${String(outcome)}`);
}

/** A readable label such as "I1=v2, I2=v1". */
export function describeOutcome(domain: Domain, outcome: Outcome): string {
  return decodeOutcome(domain, outcome)
    .map((v, i) => {
      const issue = domain.issues[i] as Issue;
      return `${issue.name}=${issue.values[v]}`;
    })
    .join(", ");
}

/**
 * A flat table of value indices: `table[outcome * issues + issue]`. Built once per domain and
 * shared, because utilities and opponent models read it in their inner loops.
 */
export type ValueTable = Uint8Array | Uint16Array;

const valueTables = new WeakMap<Domain, ValueTable>();

export function valueTable(domain: Domain): ValueTable {
  const cached = valueTables.get(domain);
  if (cached) return cached;
  const k = domain.radices.length;
  const widest = Math.max(...domain.radices);
  if (widest > 65_536) throw new RangeError("issues with more than 65536 values are not supported");
  const table = widest <= 256 ? new Uint8Array(domain.size * k) : new Uint16Array(domain.size * k);
  const digits = new Array<number>(k).fill(0);
  for (let o = 0; o < domain.size; o++) {
    for (let i = 0; i < k; i++) table[o * k + i] = digits[i] as number;
    // Increment the mixed-radix counter, least significant digit (last issue) first.
    for (let i = k - 1; i >= 0; i--) {
      const next = (digits[i] as number) + 1;
      if (next < (domain.radices[i] as number)) {
        digits[i] = next;
        break;
      }
      digits[i] = 0;
    }
  }
  valueTables.set(domain, table);
  return table;
}
