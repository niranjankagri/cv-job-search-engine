/** Counts requests per caller in fixed time windows. In memory: enough for one small server. */
export class Limiter {
  private readonly counts = new Map<string, number>();
  private window = -1;

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  /** False when the caller has used up this window. */
  allow(caller: string): boolean {
    const window = Math.floor(this.now() / this.windowMs);
    if (window !== this.window) {
      this.window = window;
      this.counts.clear();
    }
    const count = (this.counts.get(caller) ?? 0) + 1;
    this.counts.set(caller, count);
    return count <= this.max;
  }
}

/** Keeps answers for a while, and lets callers who ask for the same thing at once share one request. */
export class AnswerCache {
  private readonly answers = new Map<string, { readonly until: number; readonly value: Promise<unknown> }>();

  constructor(
    private readonly keepMs: number,
    private readonly maxEntries = 100,
    private readonly now: () => number = Date.now,
  ) {}

  get(key: string, ask: () => Promise<unknown>): Promise<unknown> {
    const kept = this.answers.get(key);
    if (kept && kept.until > this.now()) return kept.value;
    const value = ask();
    this.answers.delete(key);
    this.answers.set(key, { until: this.now() + this.keepMs, value });
    // A failure is not kept.
    value.catch(() => this.answers.delete(key));
    const oldest = this.answers.keys().next().value;
    if (this.answers.size > this.maxEntries && oldest !== undefined) this.answers.delete(oldest);
    return value;
  }
}
