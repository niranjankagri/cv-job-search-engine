/**
 * Numbers for the dashboard, all counted from the user's own searches and applications. Pure functions: what is not
 * known is left out or named "Not given", never estimated.
 */
import { countryByCode } from '../knowledge/places';
import { ARRANGEMENT_LABEL, type ArrangementKind } from '../match/arrangement';
import { countriesOf } from '../match/eligibility';
import type { Job, ScoredJob } from '../model/types';
import { sourceInfo } from '../jobs/source-factory';
import { day, everHad, wasSent, type Application, type Applications } from '../tracker/application';

export interface Count {
  readonly label: string;
  readonly count: number;
}

const DAY = 86_400_000;

function tally(labels: Iterable<string>): Count[] {
  const counts = new Map<string, number>();
  for (const label of labels) counts.set(label, (counts.get(label) ?? 0) + 1);
  return [...counts].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count);
}

/** The biggest `max` groups, the rest in one. */
export function top(counts: readonly Count[], max: number): Count[] {
  if (counts.length <= max) return [...counts];
  const rest = counts.slice(max - 1).reduce((sum, c) => sum + c.count, 0);
  return [...counts.slice(0, max - 1), { label: 'Other', count: rest }];
}

export interface Overview {
  readonly discovered: number;
  readonly eligible: number;
  readonly strong: number;
  readonly fresh: number;
  readonly saved: number;
  readonly sent: number;
  readonly interviews: number;
  readonly offers: number;
  readonly rejected: number;
  readonly followUps: number;
}

export interface OverviewInput {
  readonly results: readonly ScoredJob[];
  readonly saved: Readonly<Record<string, Job>>;
  readonly applications: Applications;
  /** Ids of the jobs the last search found for the first time. */
  readonly fresh: ReadonlySet<string>;
}

export function overview({ results, saved, applications, fresh }: OverviewInput): Overview {
  const usable = results.filter((r) => !r.excluded);
  const list = Object.values(applications);
  const count = (keep: (application: Application) => boolean) => list.filter(keep).length;
  return {
    discovered: usable.length,
    eligible: usable.filter((r) => !r.blocked).length,
    strong: usable.filter((r) => !r.blocked && r.verdict === 'strong').length,
    fresh: usable.filter((r) => fresh.has(r.job.id)).length,
    saved: Object.keys(saved).length,
    sent: count(wasSent),
    interviews: count((a) => a.status === 'interview-scheduled'),
    offers: count((a) => everHad(a, 'offer', 'accepted')),
    rejected: count((a) => a.status === 'rejected'),
    followUps: count((a) => !!a.followUpOn && !['accepted', 'rejected', 'withdrawn', 'archived'].includes(a.status)),
  };
}

/** Ten-point groups, 0-9 to 90-100. */
export const scoreDistribution = (results: readonly ScoredJob[]): Count[] =>
  Array.from({ length: 10 }, (_, i) => ({
    label: i === 9 ? '90-100' : `${i * 10}-${i * 10 + 9}`,
    count: results.filter((r) => Math.min(9, Math.floor(r.score / 10)) === i).length,
  }));

export const byArrangement = (results: readonly ScoredJob[]): Count[] =>
  (['remote', 'hybrid', 'onsite'] as const satisfies readonly ArrangementKind[]).map((kind) => ({
    label: ARRANGEMENT_LABEL[kind],
    count: results.filter((r) => r.features.arrangement.kind === kind).length,
  }));

/** A job open to several countries counts in each; without a country it is "Worldwide or not given". */
export const byCountry = (results: readonly ScoredJob[]): Count[] =>
  tally(
    results.flatMap(({ job, features }) => {
      // For a remote job: the countries it is limited to.
      const codes = [...(features.place.countries.size > 0 ? features.place.countries : countriesOf(job, features))];
      return codes.length ? codes.map((code) => countryByCode(code)?.name ?? code) : ['Worldwide or not given'];
    }),
  );

export interface SourceShare extends Count {
  readonly averageScore: number;
  readonly good: number;
}

/** Which board brings jobs that fit. */
export function bySource(results: readonly ScoredJob[]): SourceShare[] {
  return tally(results.map((r) => sourceInfo(r.job.source).name)).map(({ label, count }) => {
    const own = results.filter((r) => sourceInfo(r.job.source).name === label);
    return {
      label,
      count,
      averageScore: Math.round(own.reduce((sum, r) => sum + r.score, 0) / own.length),
      good: own.filter((r) => !r.blocked && r.score >= 50).length,
    };
  });
}

export interface SkillDemand extends Count {
  readonly have: boolean;
  /** How many of them say it is required. */
  readonly mandatory: number;
}

/** Skills the relevant jobs ask for, the most asked first. */
export function skillDemand(results: readonly ScoredJob[]): SkillDemand[] {
  const demand = new Map<string, { count: number; mandatory: number; have: boolean }>();
  for (const { features, missingSkills } of results) {
    const missing = new Set(missingSkills);
    for (const { name, necessity } of features.requirements) {
      if (necessity === 'unnecessary' || !features.hardSkills.includes(name)) continue;
      const entry = demand.get(name) ?? { count: 0, mandatory: 0, have: !missing.has(name) };
      entry.count += 1;
      if (necessity === 'mandatory') entry.mandatory += 1;
      demand.set(name, entry);
    }
  }
  return [...demand].map(([label, entry]) => ({ label, ...entry })).sort((a, b) => b.count - a.count);
}

/** Jobs worth learning for: open to the person and in their field. */
export const relevant = (results: readonly ScoredJob[]): ScoredJob[] =>
  results.filter((r) => !r.excluded && !r.blocked && r.score >= 30);

export interface LearningPriority extends SkillDemand {
  /** Share of the relevant jobs that name it, 0-1. */
  readonly share: number;
  readonly priority: 'high' | 'medium' | 'low';
}

/** Skills the person lacks, by how many relevant jobs ask for them; "required" counts double. */
export function skillGaps(results: readonly ScoredJob[]): LearningPriority[] {
  const jobs = relevant(results);
  return skillDemand(jobs)
    .filter((skill) => !skill.have)
    .map((skill): LearningPriority => {
      const share = skill.count / jobs.length;
      const weight = (skill.count + skill.mandatory) / jobs.length;
      return { ...skill, share, priority: weight >= 0.3 ? 'high' : weight >= 0.12 ? 'medium' : 'low' };
    })
    .sort((a, b) => b.count + b.mandatory - (a.count + a.mandatory));
}

/** How far the sent applications got. Each step includes those that went further. */
export function funnel(applications: Applications): Count[] {
  const sent = Object.values(applications).filter(wasSent);
  const reached = (...statuses: Parameters<typeof everHad> extends [unknown, ...infer S] ? S : never) =>
    sent.filter((a) => everHad(a, ...statuses)).length;
  return [
    { label: 'Applied', count: sent.length },
    {
      label: 'Assessment or interview',
      count: reached('assessment', 'interview-scheduled', 'interview-completed', 'offer', 'accepted'),
    },
    { label: 'Interview', count: reached('interview-scheduled', 'interview-completed', 'offer', 'accepted') },
    { label: 'Offer', count: reached('offer', 'accepted') },
    { label: 'Accepted', count: reached('accepted') },
  ];
}

/** Applications sent per week, oldest first, empty weeks included. */
export function applicationTrend(applications: Applications, now: Date, weeks = 8): Count[] {
  const dates = Object.values(applications).flatMap((a) => (wasSent(a) && a.appliedOn ? [a.appliedOn] : []));
  // Weeks start on Monday, in UTC like all dates here.
  const monday = now.getTime() - ((now.getUTCDay() + 6) % 7) * DAY;
  return Array.from({ length: weeks }, (_, i) => {
    const from = new Date(monday - (weeks - 1 - i) * 7 * DAY);
    const to = day(new Date(from.getTime() + 7 * DAY));
    return {
      label: from.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }),
      count: dates.filter((date) => date >= day(from) && date < to).length,
    };
  });
}

export const RANGES = { all: 'All time', '7': 'Last 7 days', '30': 'Last 30 days', '90': 'Last 90 days' } as const;
export type Range = keyof typeof RANGES;

const since = (range: Range, now: Date): string =>
  range === 'all' ? '' : new Date(now.getTime() - Number(range) * DAY).toISOString();

/** Jobs first seen within the range. A job without a note of when it was seen is from this visit. */
export const seenWithin = (
  results: readonly ScoredJob[],
  seen: Readonly<Record<string, string>>,
  range: Range,
  now: Date,
): ScoredJob[] => results.filter((r) => (seen[r.job.id] ?? now.toISOString()) >= since(range, now));

/** Applications that were started or sent within the range. */
export const startedWithin = (applications: Applications, range: Range, now: Date): Applications =>
  Object.fromEntries(
    Object.entries(applications).filter(
      ([, a]) => (a.appliedOn ? `${a.appliedOn}T23:59:59Z` : (a.history[0]?.at ?? '')) >= since(range, now),
    ),
  );
