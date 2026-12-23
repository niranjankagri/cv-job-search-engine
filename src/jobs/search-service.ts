/**
 * Runs one search over all chosen boards.
 *
 * Boards are asked in parallel and independently: one that is down or slow costs its own results only, and the
 * page says which board failed. Postings that several boards carry (same title and company) are shown once.
 */
import type { Job, SourceId } from '../model/types';
import type { HttpClient } from './http';
import { fetchJobs, type JobSource, type SearchQuery } from './sources/source';

export interface SourceOutcome {
  readonly source: SourceId;
  readonly name: string;
  readonly count: number;
  readonly error?: string;
}

export interface SearchResult {
  readonly jobs: readonly Job[];
  readonly outcomes: readonly SourceOutcome[];
}

const dedupeKey = (job: Job): string =>
  `${job.title}|${job.company}`.toLowerCase().replace(/[^\p{L}\p{N}|]+/gu, '');

/** Newer posting wins when two boards carry the same job. */
export function dedupe(jobs: readonly Job[]): Job[] {
  const byKey = new Map<string, Job>();
  for (const job of jobs) {
    const key = dedupeKey(job);
    const existing = byKey.get(key);
    if (!existing || (job.postedAt ?? '') > (existing.postedAt ?? '')) byKey.set(key, job);
  }
  return [...byKey.values()];
}

export async function search(
  sources: readonly JobSource[],
  query: SearchQuery,
  http: HttpClient,
  /** Called each time a board has answered or failed. */
  onAnswer: (answered: number) => void = () => undefined,
): Promise<SearchResult> {
  let answered = 0;
  const settled = await Promise.allSettled(
    sources.map((source) => fetchJobs(source, query, http).finally(() => onAnswer((answered += 1)))),
  );
  const outcomes: SourceOutcome[] = [];
  const jobs: Job[] = [];
  settled.forEach((result, i) => {
    const source = sources[i];
    if (!source) return;
    const { id, name } = source.info;
    if (result.status === 'fulfilled') {
      jobs.push(...result.value);
      outcomes.push({ source: id, name, count: result.value.length });
    } else {
      const reason = result.reason as unknown;
      const message = reason instanceof Error ? reason.message : String(reason);
      outcomes.push({ source: id, name, count: 0, error: message });
    }
  });
  return { jobs: dedupe(jobs), outcomes };
}
