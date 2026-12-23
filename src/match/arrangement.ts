/**
 * Where the work is done: remote, hybrid or on-site.
 *
 * A board's "remote" flag is often wrong: boards for remote work list hybrid jobs too. The flag is therefore checked
 * against the title, the location and the description. When they contradict each other the more restrictive reading
 * wins, and the contradiction is reported, so nobody plans around a remote job that needs two days in an office.
 */
import type { Job } from '../model/types';
import { quote, sentencesOf } from './sentences';

export type ArrangementKind = 'remote' | 'hybrid' | 'onsite';

export interface Arrangement {
  readonly kind: ArrangementKind;
  /** The words that decided it, when they are not the board's own flag. */
  readonly evidence?: string;
  /** Set when the board and the posting disagree. */
  readonly conflict?: string;
}

/** "Hybrid" also describes clouds, apps and cars. */
const HYBRID_WORD =
  /\bhybrid\b(?!\s+(?:cloud|app|apps|mobile|infrastructure|vehicle|vehicles|car|cars|architecture|it\b|search|model of care|electric))/i;
const HYBRID_WORK =
  /\bhybrid(?:es)?[\s-]+(?:work\w*|role|position|job|model|set-?up|schedule|remote|office|arrangement|environment|policy|arbeit\w*)\b|\b(?:\d|one|two|three|four|zwei|drei)(?:\s*(?:-|to|or)\s*\w+)?\s+days?\s+(?:a|per|each)\s+week\s+(?:in|at|from|on)\s*(?:the|our|a)?\s*(?:\w+\s+)?(?:office|site|on-?site)\b|\b(?:\d|one|two|three|four)\s+(?:office|on-?site)\s+days?\b|\b(?:\d|one|two|three|four)\s+days?\s+(?:in[- ]office|on-?site)\b/i;
const OFFERS_REMOTE =
  /\b(?:remote or hybrid|hybrid or (?:fully )?remote|hybrid\/remote|remote\/hybrid|fully remote (?:is )?(?:possible|available|option))\b/i;
const ONSITE_WORK =
  /\b(?:fully on-?site|on-?site only|100% on-?site|this is an on-?site (?:role|position|job)|not (?:a )?remote(?: role| position| job)?|no remote(?: work)?)\b/i;
const REMOTE_WORD = /\b(?:fully remote|100% remote|remote)\b/i;

const find = (text: string, regex: RegExp): string | undefined =>
  sentencesOf(text).find((sentence) => regex.test(sentence));

export function arrangementOf(
  job: Pick<Job, 'title' | 'location' | 'description' | 'remote' | 'arrangement'>,
): Arrangement {
  const stated: ArrangementKind = job.arrangement ?? (job.remote ? 'remote' : 'onsite');
  const heading = [job.title, job.location].find((text) => HYBRID_WORD.test(text) && !OFFERS_REMOTE.test(text));
  const sentence = OFFERS_REMOTE.test(job.description) ? undefined : find(job.description, HYBRID_WORK);
  const hybrid = heading ?? sentence;
  const onsite = find(job.description, ONSITE_WORK);

  if (stated === 'remote') {
    const found: ArrangementKind | undefined = hybrid ? 'hybrid' : onsite ? 'onsite' : undefined;
    if (!found) return { kind: 'remote' };
    const evidence = quote(hybrid ?? onsite ?? '');
    return {
      kind: found,
      evidence,
      conflict: `The board says remote, the posting says ${found === 'hybrid' ? 'hybrid' : 'on-site'}`,
    };
  }
  if (stated === 'onsite' && hybrid) return { kind: 'hybrid', evidence: quote(hybrid) };
  if (REMOTE_WORD.test(job.title) && !job.arrangement) {
    return { kind: stated, evidence: job.title, conflict: 'The title says remote, the board does not' };
  }
  return { kind: stated };
}

export const ARRANGEMENT_LABEL: Readonly<Record<ArrangementKind, string>> = {
  remote: 'Remote',
  hybrid: 'Hybrid',
  onsite: 'On-site',
};
