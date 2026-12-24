/** How much a score can be trusted: a posting of two lines leaves most questions open, whatever its number is. */
import type { Job } from '../model/types';
import type { JobFeatures } from './job-features';
import { quote } from './sentences';

export type DataConfidence = 'high' | 'medium' | 'low';

export interface JobConfidence {
  readonly level: DataConfidence;
  /** A few lines without the skills it needs: no number means much here. */
  readonly thin: boolean;
  /** What the posting does not say. */
  readonly missing: readonly string[];
}

export function jobConfidence(job: Job, features: JobFeatures): JobConfidence {
  const { description } = job;
  const short = description.length < 300;
  const cutOff = /(?:\.\.\.|…)\s*$/.test(description) && description.length < 1200;
  // The title's own words are not a description of the job.
  const names = features.units.filter((unit) => unit.evidence !== quote(job.title)).length;
  const missing = [
    short ? 'a full description' : cutOff ? 'the rest of its description' : '',
    names < 2 ? 'the skills it needs' : '',
    features.level || features.experience ? '' : 'the level or years of experience',
    features.place.unknown ? 'a place or country' : '',
    job.postedAt ? '' : 'the date of posting',
  ].filter(Boolean);
  const thin = short && names < 2;
  const level = thin ? 'low' : missing.length === 0 ? 'high' : missing.length > 2 ? 'low' : 'medium';
  return { level, thin, missing };
}
