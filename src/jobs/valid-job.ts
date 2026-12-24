/** Refuses postings that cannot be used, and links that are not web addresses, before anything else sees them. */
import type { Job } from '../model/types';
import { closingDateIn } from './closing-date';

const DAY = 86_400_000;

/** Only http(s): a posting must not be able to put a "javascript:" address behind a button. */
export function safeUrl(url: string | undefined): string | undefined {
  try {
    const { protocol } = new URL(url ?? '');
    return protocol === 'https:' || protocol === 'http:' ? url : undefined;
  } catch {
    return undefined;
  }
}

export const isExpired = (job: Job, now: Date): boolean => !!job.expiresAt && Date.parse(job.expiresAt) < now.getTime();

/** The job with unusable parts removed, or undefined when it has no title or address. */
export function validJob(job: Job, now: Date): Job | undefined {
  if (!job.title.trim() || !safeUrl(job.url)) return undefined;
  const { postedAt, logo, ...rest } = job;
  const closing = job.expiresAt ? undefined : closingDateIn(job.description);
  const time = postedAt ? Date.parse(postedAt) : NaN;
  // A date in the future is a mistake; a day ahead can be a time zone.
  const plausible = time <= now.getTime() + DAY;
  return {
    ...rest,
    ...(closing ? { expiresAt: closing } : {}),
    ...(postedAt && plausible ? { postedAt } : {}),
    ...(logo && safeUrl(logo) ? { logo } : {}),
  };
}
