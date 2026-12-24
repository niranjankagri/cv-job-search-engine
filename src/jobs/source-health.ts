/** How reliably each board has answered lately, so a board that is down looks different from one without jobs. */
import type { SourceOutcome } from './search-service';

export interface SourceHealth {
  /** ISO date-times. */
  readonly lastTried: string;
  readonly lastOk?: string;
  readonly lastError?: string;
  /** Failed searches in a row. */
  readonly failures: number;
  /** Searches in a row that were answered without a job. */
  readonly empty: number;
}
export type HealthByName = Readonly<Record<string, SourceHealth>>;

/** One failure happens to every service; three in a row do not. */
const DOWN_AFTER = 3;
const SILENT_AFTER = 3;

export type HealthState = 'ok' | 'failing' | 'down' | 'silent';

export function stateOf({ failures, empty }: SourceHealth): HealthState {
  if (failures >= DOWN_AFTER) return 'down';
  if (failures > 0) return 'failing';
  return empty >= SILENT_AFTER ? 'silent' : 'ok';
}

/** Answers from the cache say nothing new about a board. */
export function nextHealth(health: HealthByName, outcomes: readonly SourceOutcome[], now: Date): HealthByName {
  const at = now.toISOString();
  const news = outcomes.flatMap(({ name, count, error, stale, cached }): [string, SourceHealth][] => {
    const before = health[name];
    const problem = error ?? stale;
    if (problem)
      return [
        [
          name,
          {
            lastTried: at,
            ...(before?.lastOk ? { lastOk: before.lastOk } : {}),
            lastError: problem,
            failures: (before?.failures ?? 0) + 1,
            empty: before?.empty ?? 0,
          },
        ],
      ];
    if (cached) return [];
    return [[name, { lastTried: at, lastOk: at, failures: 0, empty: count === 0 ? (before?.empty ?? 0) + 1 : 0 }]];
  });
  return { ...health, ...Object.fromEntries(news) };
}

/** Undefined while there is nothing to say. `date` writes an ISO date-time for the reader. */
export function describeHealth(health: SourceHealth | undefined, date: (iso: string) => string): string | undefined {
  if (!health) return undefined;
  const last = health.lastOk ? `last answered ${date(health.lastOk)}` : 'has not answered yet';
  switch (stateOf(health)) {
    case 'ok':
      return undefined;
    case 'failing':
      return `did not answer last time, ${last}`;
    case 'down':
      return `failed ${health.failures} times in a row, ${last}`;
    case 'silent':
      return `answered without a job for you ${health.empty} times in a row`;
  }
}

export const isHealth = (value: unknown): value is SourceHealth => {
  if (typeof value !== 'object' || value === null) return false;
  const { lastTried, failures, empty } = value as Record<string, unknown>;
  return typeof lastTried === 'string' && typeof failures === 'number' && typeof empty === 'number';
};
