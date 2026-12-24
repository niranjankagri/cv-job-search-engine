/** What the user says about a recommended job. Stored with the few facts it is about, so it outlives the posting. */
import { levelOfTitle, roleWords } from '../knowledge/titles';
import { countriesOf } from '../match/eligibility';
import type { Level } from '../knowledge/titles';
import { jobFeatures } from '../match/job-features';
import type { Job } from '../model/types';

export const FEEDBACK = {
  relevant: 'Relevant job',
  'irrelevant-role': 'Irrelevant role',
  'wrong-location': 'Wrong location',
  'wrong-seniority': 'Wrong seniority',
  'salary-low': 'Salary too low',
  'no-sponsorship': 'Missing sponsorship',
  'already-applied': 'Already applied',
  company: 'Not interested in this company',
} as const;
export type FeedbackKind = keyof typeof FEEDBACK;

export interface JobFacts {
  readonly title: string;
  readonly company: string;
  /** The words that make the role, without level and filler. */
  readonly role: string;
  /** "DE", or "remote" for a remote job without a country. */
  readonly places: readonly string[];
  readonly level?: Level;
  readonly industries: readonly string[];
  readonly currency?: string;
  readonly yearlyMax?: number;
}

export interface Feedback {
  readonly kind: FeedbackKind;
  /** ISO date-time. */
  readonly at: string;
  readonly facts: JobFacts;
}

export const roleOf = (title: string): string => [...roleWords(title)].sort().join(' ');
export const companyOf = (name: string): string => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

export function factsOf(job: Job): JobFacts {
  const features = jobFeatures(job);
  const countries = [...countriesOf(job, features)];
  const level = levelOfTitle(job.title) ?? features.level;
  const { salary } = features;
  return {
    title: job.title,
    company: job.company,
    role: roleOf(job.title),
    // Dozens of countries say nothing about a preference.
    places:
      countries.length === 0
        ? features.arrangement.kind === 'remote'
          ? ['remote']
          : []
        : countries.length <= 3
          ? countries
          : [],
    ...(level ? { level } : {}),
    industries: features.industries,
    ...(salary?.currency ? { currency: salary.currency, yearlyMax: salary.yearlyMax } : {}),
  };
}

const isText = (value: unknown): value is string => typeof value === 'string';
const isTexts = (value: unknown): value is string[] => Array.isArray(value) && value.every(isText);

export function isFeedback(value: unknown): value is Feedback {
  if (typeof value !== 'object' || value === null) return false;
  const { kind, at, facts } = value as Record<string, unknown>;
  if (!isText(kind) || !(kind in FEEDBACK) || !isText(at) || typeof facts !== 'object' || facts === null) return false;
  const f = facts as Record<string, unknown>;
  return isText(f.title) && isText(f.company) && isText(f.role) && isTexts(f.places) && isTexts(f.industries);
}
