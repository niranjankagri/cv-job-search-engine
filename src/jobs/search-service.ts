/**
 * Runs one search over all chosen boards.
 *
 * Boards are asked in parallel and independently: one that is down or slow costs its own results only, and the page
 * shows what the others found while it waits. Unusable and closed postings are dropped (jobs/valid-job.ts), and
 * postings that several boards carry are shown once (jobs/dedupe.ts).
 */
import type { Job, SourceId } from '../model/types';
import type { AnswerInfo } from './cache';
import { dedupe } from './dedupe';
import type { HttpClient, HttpOptions } from './http';
import { fetchJobs, type JobSource, type SearchQuery } from './sources/source';
import { isExpired, validJob } from './valid-job';

export interface SourceOutcome {
  readonly source: SourceId;
  readonly name: string;
  readonly count: number;
  readonly error?: string;
  /** The board failed with this message; its jobs are those of its last answer. */
  readonly stale?: string;
  /** Closed or unusable postings that were left out. */
  readonly dropped?: number;
  /** When the board gave this answer, and whether it was kept from an earlier search. */
  readonly answeredAt?: number;
  readonly cached?: boolean;
}

export interface SearchResult {
  readonly jobs: readonly Job[];
  readonly outcomes: readonly SourceOutcome[];
}

/** What a finished search amounts to. "no-jobs": every board answered, none had a posting. */
export type SearchVerdict = 'found' | 'no-jobs' | 'all-failed' | 'some-failed';

export function searchVerdict(outcomes: readonly SourceOutcome[]): SearchVerdict {
  const failed = outcomes.filter((o) => o.error).length;
  if (outcomes.length > 0 && failed === outcomes.length) return 'all-failed';
  if (failed > 0) return 'some-failed';
  return outcomes.some((o) => o.count > 0) ? 'found' : 'no-jobs';
}

export interface SearchOptions extends HttpOptions {
  readonly now?: () => Date;
  /** What the cache knows about an answer (see cachedClient). */
  readonly answerInfo?: (url: string) => AnswerInfo | undefined;
}

export async function search(
  sources: readonly JobSource[],
  query: SearchQuery,
  http: HttpClient,
  /** Called each time a board has answered or failed, with everything found so far. */
  onAnswer: (answered: number, soFar: SearchResult) => void = () => undefined,
  { now = () => new Date(), answerInfo, signal, fresh }: SearchOptions = {},
): Promise<SearchResult> {
  const found = new Map<JobSource, { jobs: readonly Job[]; outcome: SourceOutcome }>();
  const request: HttpOptions = { ...(signal ? { signal } : {}), ...(fresh ? { fresh } : {}) };
  // In the order the boards were chosen, whichever answered first: the list must not depend on network speed.
  const soFar = (): SearchResult => {
    const done = sources.flatMap((source) => found.get(source) ?? []);
    return { jobs: dedupe(done.flatMap((d) => d.jobs)), outcomes: done.map((d) => d.outcome) };
  };
  await Promise.all(
    sources.map(async (source) => {
      const { id, name } = source.info;
      try {
        const all = await fetchJobs(source, query, http, request);
        const jobs = all.flatMap((job) => validJob(job, now()) ?? []).filter((job) => !isExpired(job, now()));
        const info = source.urls(query).flatMap((url) => answerInfo?.(url) ?? []);
        const stale = info.find((i) => i.failed)?.failed;
        const outcome: SourceOutcome = {
          source: id,
          name,
          count: jobs.length,
          ...(stale ? { stale } : {}),
          ...(all.length > jobs.length ? { dropped: all.length - jobs.length } : {}),
          ...(info.length > 0
            ? { answeredAt: Math.min(...info.map((i) => i.savedAt)), cached: info.every((i) => i.cached) }
            : {}),
        };
        found.set(source, { jobs, outcome });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        found.set(source, { jobs: [], outcome: { source: id, name, count: 0, error: message } });
      }
      if (!signal?.aborted) onAnswer(found.size, soFar());
    }),
  );
  return soFar();
}
