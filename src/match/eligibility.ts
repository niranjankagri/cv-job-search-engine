/**
 * Can the person take this job, and when? Kept apart from the score, which only says how well the work fits: a perfect
 * match that is closed to the person's country stays a perfect match with a visible restriction.
 *
 * - "eligible": now, from where they live, with nothing in the posting against it;
 * - "relocation": after moving to a country where they may already work;
 * - "sponsorship": after moving, and the posting says that it sponsors the visa;
 * - "check": something is unclear, contradictory or not mentioned, and has to be asked;
 * - "ineligible": the posting (or the person's own preferences) rules it out, and says so.
 * What a posting does not mention is reported as unknown, never as confirmed.
 */
import { countryByCode } from '../knowledge/places';
import type { Job, Profile, RuleResult } from '../model/types';
import type { JobFeatures } from './job-features';
import { languageGaps } from './language-fit';
import { describePlace, placeIncludes } from './place';
import { hoursOutside } from './time-zones';
import { describeScope, targetsIn, workScope, type WorkScope } from './work-location';

export type EligibilityStatus = 'eligible' | 'relocation' | 'sponsorship' | 'check' | 'ineligible';

export const ELIGIBILITY_LABEL: Readonly<Record<EligibilityStatus, string>> = {
  eligible: 'Eligible now',
  relocation: 'Eligible after relocation',
  sponsorship: 'Eligible with sponsorship',
  check: 'Verification required',
  ineligible: 'Ineligible',
};

export type EligibilityTopic =
  | 'place'
  | 'work-right'
  | 'licence'
  | 'visa'
  | 'relocation'
  | 'arrangement'
  | 'language'
  | 'time-zone'
  | 'employment'
  | 'expired';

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
  /** The person would have to move to another country first. */
  readonly moves: boolean;
  /** They would also need permission to work there. */
  readonly abroad: boolean;
  /** From where the job can be done. */
  readonly scope: WorkScope;
  /** What a positive answer rests on, with the posting's own words. */
  readonly basis: { readonly text: string; readonly evidence?: string };
}

/** Countries of a job done at a place; empty for remote jobs and unknown places. */
export function countriesOf(job: Job, features: JobFeatures): ReadonlySet<string> {
  if (features.arrangement.kind === 'remote') return new Set();
  if (features.place.countries.size > 0) return features.place.countries;
  return new Set(job.countryHint ? [job.countryHint] : []);
}

const names = (codes: Iterable<string>): string =>
  [...codes].map((code) => countryByCode(code)?.name ?? code).join(', ');

function permissionIssues(features: JobFeatures, profile: Profile, abroad: boolean, there: string): EligibilityIssue[] {
  const { preference, countryCode } = profile;
  const allowed = [countryCode, ...(preference.authorizedCountries ?? [])].filter((c): c is string => !!c);
  const { workRight, licence, visa, relocation } = features;
  const issues: EligibilityIssue[] = [];

  if (workRight && allowed.length > 0) {
    const place = workRight.place;
    const isAllowed = place.unknown ? !abroad : allowed.some((code) => placeIncludes(place, code));
    const where = place.unknown ? there || 'the country of the job' : describePlace(place);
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
  // The profile does not know licences, so this is a question and never a refusal.
  if (licence && allowed.length > 0 && !allowed.includes(licence.country)) {
    const text = `Asks for a professional licence of ${names([licence.country])}`;
    issues.push({ topic: 'licence', kind: 'check', text, evidence: licence.evidence });
  }
  if (!abroad) return issues;

  const evidence = visa.evidence[0] ? { evidence: visa.evidence[0] } : {};
  // Someone who did not say that they need a visa is told what the posting says, and not ruled out by it.
  if (visa.status === 'unavailable') {
    const kind = preference.needsVisa ? 'blocks' : 'check';
    issues.push({ topic: 'visa', kind, text: `No visa sponsorship for ${there}`, ...evidence });
  } else if (visa.status === 'conflicting') {
    issues.push({ topic: 'visa', kind: 'check', text: 'Contradictory statements about visa sponsorship', ...evidence });
  } else if (visa.status === 'unknown' && preference.needsVisa !== false) {
    issues.push({ topic: 'visa', kind: 'check', text: `Does not say whether it sponsors a visa for ${there}` });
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

function languageIssues(features: JobFeatures, profile: Profile): EligibilityIssue[] {
  const gaps = languageGaps(features, profile);
  const [first] = gaps;
  if (first && profile.preference.englishOnly) {
    return [{ topic: 'language', kind: 'blocks', text: `Needs ${first.name}, you asked for jobs in English` }];
  }
  return gaps.map(({ text }) => ({ topic: 'language', kind: 'check', text }));
}

/** Questions about where the person must live that the posting leaves open or answers twice. */
function placeIssues(job: Job, features: JobFeatures, profile: Profile, scope: WorkScope): EligibilityIssue[] {
  const { place, hiringLimit } = features;
  if (scope === 'unstated')
    return [{ topic: 'place', kind: 'check', text: 'Does not say from which countries it can be done' }];
  if ((scope === 'hybrid' || scope === 'onsite') && countriesOf(job, features).size === 0) {
    const where = job.location ? `"${job.location}"` : 'the posting';
    return [{ topic: 'place', kind: 'check', text: `The country of the workplace is not clear from ${where}` }];
  }
  if (!profile.countryCode) {
    return place.anywhere || place.unknown
      ? []
      : [{ topic: 'place', kind: 'check', text: 'Set your country in the profile to see whether you can take it' }];
  }
  if (scope === 'home' && hiringLimit && !placeIncludes(hiringLimit.place, profile.countryCode)) {
    const text = `The board opens it to your country, the text to ${describePlace(hiringLimit.place)}`;
    return [{ topic: 'place', kind: 'check', text, evidence: hiringLimit.evidence }];
  }
  return [];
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
  const { countryCode, preference } = profile;
  const authorized = preference.authorizedCountries ?? [];
  const { place, hiringLimit, visa } = features;
  const scope = workScope(features, profile);
  const remote = features.arrangement.kind === 'remote';
  const limited = remote ? !place.anywhere && !place.unknown : countriesOf(job, features).size > 0;
  const isThere = (code: string) => (remote ? placeIncludes(place, code) : countriesOf(job, features).has(code));
  const moves = !!countryCode && limited && !isThere(countryCode);
  const abroad = moves && !authorized.some(isThere);
  const targets = targetsIn(features, profile);
  const there = remote ? names(targets) || describePlace(place) : names(countriesOf(job, features));

  const closed: EligibilityIssue[] = placeRule?.blocked
    ? [
        {
          topic: 'place',
          kind: 'blocks',
          text: placeRule.reasons[0]?.text ?? 'Not open to you',
          ...(remote && hiringLimit ? { evidence: hiringLimit.evidence } : {}),
        },
      ]
    : placeIssues(job, features, profile, scope);
  const permission = permissionIssues(features, profile, abroad, there);
  const issues = [
    ...closed,
    // Open questions about a visa do not matter for a job that is closed anyway.
    ...(placeRule?.blocked ? permission.filter((issue) => issue.kind === 'blocks') : permission),
    ...languageIssues(features, profile),
    ...otherIssues(job, features, profile, now),
  ].sort((a, b) => Number(b.kind === 'blocks') - Number(a.kind === 'blocks'));

  const status: EligibilityStatus = issues.some((i) => i.kind === 'blocks')
    ? 'ineligible'
    : issues.length > 0
      ? 'check'
      : abroad && visa.status === 'available'
        ? 'sponsorship'
        : moves
          ? 'relocation'
          : 'eligible';
  const where = describeScope(scope, features);
  const said = status === 'sponsorship' ? visa.evidence[0] : (hiringLimit?.evidence ?? (job.location || undefined));
  const basis =
    status === 'sponsorship'
      ? `Offers visa sponsorship for ${there}`
      : status === 'relocation'
        ? `You would move to ${there}${authorized.some(isThere) ? ', where you may already work' : ''}`
        : remote
          ? where
          : `${where}${job.location ? ` in ${job.location}` : ''}`;
  return { status, issues, moves, abroad, scope, basis: { text: basis, ...(said ? { evidence: said } : {}) } };
}
