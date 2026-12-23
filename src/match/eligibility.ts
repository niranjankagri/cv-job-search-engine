/**
 * Can the person take this job at all? Kept apart from the score, which only says how well the work fits: a perfect
 * match that is closed to the person's country stays a perfect match with a visible restriction.
 *
 * - "ineligible": the posting (or the person's own preferences) rules it out, and says so;
 * - "check": something is unclear, contradictory, or needs a step such as a visa;
 * - "eligible": nothing in the posting speaks against it.
 * What a posting does not mention is reported as unknown, never as confirmed.
 */
import { levelRank } from '../knowledge/languages';
import { countryByCode } from '../knowledge/places';
import type { Job, Profile, RuleResult } from '../model/types';
import type { JobFeatures } from './job-features';
import { describePlace, placeIncludes } from './place';
import { hoursOutside } from './time-zones';

export type EligibilityStatus = 'eligible' | 'check' | 'ineligible';

export type EligibilityTopic =
  'place' | 'work-right' | 'visa' | 'relocation' | 'arrangement' | 'language' | 'time-zone' | 'employment' | 'expired';

export interface EligibilityIssue {
  readonly topic: EligibilityTopic;
  /** "blocks" rules the job out; "check" is for the person to clear up. */
  readonly kind: 'blocks' | 'check';
  readonly text: string;
  /** The posting's own words. */
  readonly evidence?: string;
}

export interface Eligibility {
  readonly status: EligibilityStatus;
  readonly issues: readonly EligibilityIssue[];
  /** The job is in a country where the person would need permission to work. */
  readonly abroad: boolean;
}

/** Countries of a job done at a place; empty for remote jobs and unknown places. */
export function countriesOf(job: Job, features: JobFeatures): ReadonlySet<string> {
  if (features.arrangement.kind === 'remote') return new Set();
  if (features.place.countries.size > 0) return features.place.countries;
  return new Set(job.countryHint ? [job.countryHint] : []);
}

const names = (codes: Iterable<string>): string =>
  [...codes].map((code) => countryByCode(code)?.name ?? code).join(', ');

function permissionIssues(job: Job, features: JobFeatures, profile: Profile, abroad: boolean): EligibilityIssue[] {
  const { preference, countryCode } = profile;
  const allowed = [countryCode, ...(preference.authorizedCountries ?? [])].filter((c): c is string => !!c);
  const { workRight, visa, relocation } = features;
  const issues: EligibilityIssue[] = [];
  const countries = countriesOf(job, features);

  if (workRight && allowed.length > 0) {
    const place = workRight.place;
    const isAllowed = place.unknown ? !abroad : allowed.some((code) => placeIncludes(place, code));
    const where = place.unknown ? names(countries) || 'the country of the job' : describePlace(place);
    if (!isAllowed) {
      const what = workRight.citizenship
        ? `citizenship or permanent residence (${where})`
        : `the right to work in ${where}`;
      const sponsored = !workRight.citizenship && visa.status === 'available';
      issues.push({
        topic: 'work-right',
        kind: sponsored ? 'check' : 'blocks',
        text: sponsored
          ? `Asks for ${what}, but also offers a visa`
          : `Asks for ${what}, which your profile does not show`,
        evidence: workRight.evidence,
      });
    }
  }
  if (!abroad) return issues;

  const place = names(countries);
  const evidence = visa.evidence[0] ? { evidence: visa.evidence[0] } : {};
  // Someone who did not say that they need a visa is told what the posting says, and not ruled out by it.
  if (visa.status === 'unavailable') {
    const kind = preference.needsVisa ? 'blocks' : 'check';
    issues.push({ topic: 'visa', kind, text: `No visa sponsorship for ${place}`, ...evidence });
  } else if (visa.status === 'conflicting') {
    issues.push({ topic: 'visa', kind: 'check', text: 'Contradictory statements about visa sponsorship', ...evidence });
  } else if (visa.status === 'unknown' && preference.needsVisa !== false) {
    issues.push({ topic: 'visa', kind: 'check', text: `Does not say whether it sponsors a visa for ${place}` });
  }
  if (preference.wantsRelocationHelp && relocation.status !== 'available') {
    const says = {
      unavailable: 'No help with relocation',
      unknown: 'Does not say whether it helps with relocation',
      conflicting: 'Contradictory statements about relocation help',
    }[relocation.status];
    const quoted = relocation.evidence[0] ? { evidence: relocation.evidence[0] } : {};
    issues.push({ topic: 'relocation', kind: 'check', text: says, ...quoted });
  }
  return issues;
}

const speaksEnough = (profile: Profile, name: string): boolean => {
  const language = profile.languages.find((l) => l.name === name);
  return !!language && (!language.level || levelRank(language.level) >= levelRank('B2'));
};

function languageIssues(features: JobFeatures, profile: Profile): EligibilityIssue[] {
  if (!profile.preference.englishOnly) return [];
  const other = [features.writtenIn, ...features.languages.filter((l) => l.required).map((l) => l.name)].find(
    (name) => name && name !== 'English' && !speaksEnough(profile, name),
  );
  return other ? [{ topic: 'language', kind: 'blocks', text: `Needs ${other}, you asked for jobs in English` }] : [];
}

function otherIssues(job: Job, features: JobFeatures, profile: Profile, now: Date): EligibilityIssue[] {
  const issues: EligibilityIssue[] = [];
  const { timeZones, employment } = profile.preference;
  if (job.expiresAt && Date.parse(job.expiresAt) < now.getTime()) {
    issues.push({ topic: 'expired', kind: 'blocks', text: `Closed for applications on ${job.expiresAt.slice(0, 10)}` });
  }
  const { conflict, evidence } = features.arrangement;
  if (conflict) issues.push({ topic: 'arrangement', kind: 'check', text: conflict, ...(evidence ? { evidence } : {}) });
  if (timeZones && features.timeZone && features.arrangement.kind === 'remote') {
    const hours = hoursOutside(features.timeZone.offset, timeZones);
    if (hours > 0) {
      const text = `Its working hours are ${hours} hour${hours === 1 ? '' : 's'} outside the time zones you chose`;
      issues.push({ topic: 'time-zone', kind: 'check', text, evidence: features.timeZone.evidence });
    }
  }
  if (
    employment?.length &&
    features.employment.length &&
    !features.employment.some((type) => employment.includes(type))
  ) {
    issues.push({
      topic: 'employment',
      kind: 'check',
      text: `${features.employment.join(', ')}, you asked for ${employment.join(', ')}`,
    });
  }
  return issues;
}

export function judgeEligibility(
  job: Job,
  features: JobFeatures,
  profile: Profile,
  now: Date,
  placeRule?: RuleResult,
): Eligibility {
  const allowed = [profile.countryCode, ...(profile.preference.authorizedCountries ?? [])];
  const countries = countriesOf(job, features);
  const abroad = !!profile.countryCode && countries.size > 0 && !allowed.some((code) => code && countries.has(code));
  const place: EligibilityIssue[] = placeRule?.blocked
    ? [{ topic: 'place', kind: 'blocks', text: placeRule.reasons[0]?.text ?? 'Not open to you' }]
    : [];
  const permission = permissionIssues(job, features, profile, abroad);
  const issues = [
    ...place,
    // Open questions about a visa do not matter for a job that is closed anyway.
    ...(place.length > 0 ? permission.filter((issue) => issue.kind === 'blocks') : permission),
    ...languageIssues(features, profile),
    ...otherIssues(job, features, profile, now),
  ].sort((a, b) => Number(b.kind === 'blocks') - Number(a.kind === 'blocks'));
  const status = issues.some((i) => i.kind === 'blocks') ? 'ineligible' : issues.length > 0 ? 'check' : 'eligible';
  return { status, issues, abroad };
}
