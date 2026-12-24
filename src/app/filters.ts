/**
 * What is shown of the results, and in which order.
 *
 * Every filter is one rule in FILTER_RULES: when it is active, what it lets through, how its chip reads and how to
 * switch it off. The list, the chips and "Clear all" work from the same rules, so they cannot disagree.
 */
import { RANGES, seenWithin, type Range } from '../insights/statistics';
import type { Level } from '../knowledge/titles';
import { countryByCode } from '../knowledge/places';
import { ARRANGEMENT_LABEL, type ArrangementKind } from '../match/arrangement';
import { countriesOf } from '../match/eligibility';
import type { EmploymentType } from '../match/employment';
import { STRONG_SCORE } from '../match/limits';
import { placeIncludes } from '../match/place';
import type { Job, ScoredJob, SourceId } from '../model/types';
import { sourceInfo } from '../jobs/source-factory';
import { STATUS_LABEL, wasSent, type Applications, type ApplicationStatus } from '../tracker/application';

import { JOB_DATASETS, type JobDatasetId } from '../insights/datasets';

export const SORTS = {
  score: 'Best match',
  newest: 'Newest',
  salary: 'Salary',
  coverage: 'Skill coverage',
  place: 'Location',
} as const;
export type Sort = keyof typeof SORTS;

/** Days back, "custom" for a range of dates, '' for any age. */
export const POSTED = {
  '': 'Any time',
  '1': 'Last 24 hours',
  '3': 'Last 3 days',
  '7': 'Last 7 days',
  '14': 'Last 14 days',
  '30': 'Last 30 days',
  custom: 'Between dates',
} as const;
export type Posted = keyof typeof POSTED;

export interface Filters {
  /** A group of jobs opened from the dashboard. */
  readonly dataset: JobDatasetId | '';
  /** Only jobs first seen within this time. */
  readonly found: Range;
  readonly minScore: number;
  readonly maxScore: number;
  readonly remoteOnly: boolean;
  /** Also show jobs the person cannot take (wrong country, on-site when remote only). */
  readonly showBlocked: boolean;
  /** Also show jobs where something has to be asked first (visa, country, language). */
  readonly showCheck: boolean;
  /** Only jobs that can be started now, without moving. */
  readonly eligibleNow: boolean;
  /** Remote, and open to the person's country (or to everyone). */
  readonly remoteFromHome: boolean;
  readonly remoteWorldwide: boolean;
  /** Only jobs the person would move to another country for. */
  readonly moving: boolean;
  readonly savedOnly: boolean;
  /** In title, company or place. */
  readonly text: string;
  readonly sort: Sort;
  readonly title: string;
  readonly company: string;
  readonly country: string;
  readonly city: string;
  readonly arrangements: readonly ArrangementKind[];
  /** Yearly amounts, compared only with salaries in the same currency. */
  readonly salaryMin: number;
  readonly salaryMax: number;
  readonly currency: string;
  /** Keep jobs that name no salary (or another currency) while a salary range is set. */
  readonly keepWithoutSalary: boolean;
  readonly yearsMin: number;
  readonly yearsMax: number;
  readonly levels: readonly Level[];
  readonly employment: readonly EmploymentType[];
  readonly visa: boolean;
  readonly relocation: boolean;
  /** Language the job is done in: required by it, or the one it is written in. */
  readonly language: string;
  readonly industry: string;
  readonly skills: readonly string[];
  readonly excludeWords: readonly string[];
  readonly sources: readonly SourceId[];
  readonly status: ApplicationStatus | '';
  readonly posted: Posted;
  readonly postedFrom: string;
  readonly postedTo: string;
  readonly keepWithoutDate: boolean;
  readonly hideApplied: boolean;
  readonly hideRejected: boolean;
  readonly hideDismissed: boolean;
}

export const DEFAULT_FILTERS: Filters = {
  dataset: '',
  found: 'all',
  minScore: 30,
  maxScore: 100,
  remoteOnly: false,
  showBlocked: false,
  showCheck: true,
  eligibleNow: false,
  remoteFromHome: false,
  remoteWorldwide: false,
  moving: false,
  savedOnly: false,
  text: '',
  sort: 'score',
  title: '',
  company: '',
  country: '',
  city: '',
  arrangements: [],
  salaryMin: 0,
  salaryMax: 0,
  currency: 'EUR',
  keepWithoutSalary: true,
  yearsMin: 0,
  yearsMax: 0,
  levels: [],
  employment: [],
  visa: false,
  relocation: false,
  language: '',
  industry: '',
  skills: [],
  excludeWords: [],
  sources: [],
  status: '',
  posted: '',
  postedFrom: '',
  postedTo: '',
  keepWithoutDate: true,
  hideApplied: false,
  hideRejected: true,
  hideDismissed: true,
};

/** Stored or imported filters: known fields of the right type are taken, the rest are defaults. */
export function readFilters(value: unknown): Filters {
  if (typeof value !== 'object' || value === null) return DEFAULT_FILTERS;
  const stored = value as Record<string, unknown>;
  const entries = Object.entries(DEFAULT_FILTERS).map(([name, normal]) => {
    const own = stored[name];
    const fits = Array.isArray(normal)
      ? Array.isArray(own) && own.every((item) => typeof item === 'string')
      : typeof own === typeof normal;
    return [name, fits ? own : normal];
  });
  const filters = Object.fromEntries(entries) as unknown as Filters;
  return {
    ...filters,
    ...(filters.dataset in JOB_DATASETS ? {} : { dataset: DEFAULT_FILTERS.dataset }),
    ...(filters.found in RANGES ? {} : { found: DEFAULT_FILTERS.found }),
    ...(filters.sort in SORTS ? {} : { sort: DEFAULT_FILTERS.sort }),
    ...(filters.posted in POSTED ? {} : { posted: DEFAULT_FILTERS.posted }),
  };
}

export interface FilterContext {
  readonly filters: Filters;
  readonly saved: Readonly<Record<string, Job>>;
  readonly applications: Applications;
  readonly dismissed: readonly string[];
  readonly now: Date;
  /** Jobs the last search found for the first time, and when each job was first seen. */
  readonly fresh?: ReadonlySet<string>;
  readonly seen?: Readonly<Record<string, string>>;
}

/** Exactly the jobs of a dashboard number: nothing else that was set before may hide any of them. */
export const datasetFilters = (dataset: JobDatasetId, change: Partial<Filters> = {}): Filters => ({
  ...DEFAULT_FILTERS,
  minScore: 0,
  showBlocked: true,
  hideRejected: false,
  hideDismissed: false,
  dataset,
  ...change,
});

/** Something is hidden or chosen that a fresh start would not hide or choose. The order of the list does not count. */
export const isNarrowed = (filters: Filters): boolean =>
  JSON.stringify({ ...filters, sort: '', savedOnly: false }) !==
  JSON.stringify({ ...DEFAULT_FILTERS, sort: '', savedOnly: false });

/** One press for what is wanted most. Each is a set of ordinary filters, so chips and fields show the same. */
export const QUICK_FILTERS = {
  eligible: { label: 'Eligible now', on: { eligibleNow: true }, off: { eligibleNow: false } },
  recent: { label: 'Last 7 days', on: { posted: '7' }, off: { posted: '' } },
  strong: {
    label: 'Strong matches',
    on: { minScore: STRONG_SCORE },
    off: { minScore: DEFAULT_FILTERS.minScore },
  },
} as const satisfies Readonly<Record<string, { label: string; on: Partial<Filters>; off: Partial<Filters> }>>;

export const isQuickOn = (filters: Filters, id: keyof typeof QUICK_FILTERS): boolean =>
  Object.entries(QUICK_FILTERS[id].on).every(([name, value]) => filters[name as keyof Filters] === value);

interface FilterRule {
  /** Text of the chip while the filter is active, otherwise undefined. */
  readonly chip: (filters: Filters) => string | undefined;
  readonly keep: (result: ScoredJob, context: FilterContext) => boolean;
  readonly clear: Partial<Filters>;
}

const has = (text: string, part: string): boolean => text.toLowerCase().includes(part.trim().toLowerCase());
const range = (label: string, min: number, max: number, unit = ''): string =>
  max > 0 && min > 0
    ? `${label} ${min}-${max}${unit}`
    : min > 0
      ? `${label} from ${min}${unit}`
      : `${label} up to ${max}${unit}`;

/** A place filter keeps remote jobs that are open to that country, and jobs done there. */
function inCountry(result: ScoredJob, code: string): boolean {
  const countries = countriesOf(result.job, result.features);
  if (countries.size > 0) return countries.has(code);
  return result.features.arrangement.kind === 'remote' && placeIncludes(result.features.place, code);
}

function paysWithin({ features: { salary } }: ScoredJob, f: Filters): boolean {
  if (!salary || salary.currency !== f.currency) return f.keepWithoutSalary;
  return salary.yearlyMax >= f.salaryMin && (f.salaryMax === 0 || salary.yearlyMin <= f.salaryMax);
}

function postedWithin({ job }: ScoredJob, f: Filters, now: Date): boolean {
  if (!job.postedAt) return f.keepWithoutDate;
  if (f.posted === 'custom') {
    const date = job.postedAt.slice(0, 10);
    return (!f.postedFrom || date >= f.postedFrom) && (!f.postedTo || date <= f.postedTo);
  }
  return now.getTime() - Date.parse(job.postedAt) <= Number(f.posted) * 86_400_000;
}

export const FILTER_RULES: Readonly<Record<string, FilterRule>> = {
  dataset: {
    chip: (f) => (f.dataset ? JOB_DATASETS[f.dataset].label : undefined),
    keep: (r, { filters, fresh }) => !filters.dataset || JOB_DATASETS[filters.dataset].keep(r, fresh ?? new Set()),
    clear: { dataset: '' },
  },
  found: {
    chip: (f) => (f.found === 'all' ? undefined : `Found: ${RANGES[f.found].toLowerCase()}`),
    keep: (r, { filters, seen, now }) => seenWithin([r], seen ?? {}, filters.found, now).length > 0,
    clear: { found: 'all' },
  },
  maxScore: {
    chip: (f) => (f.maxScore < 100 ? `Score up to ${f.maxScore}` : undefined),
    keep: (r, { filters }) => r.score <= filters.maxScore,
    clear: { maxScore: 100 },
  },
  remoteOnly: {
    chip: (f) => (f.remoteOnly ? 'Remote only' : undefined),
    keep: (r) => r.features.arrangement.kind === 'remote',
    clear: { remoteOnly: false },
  },
  eligibleNow: {
    chip: (f) => (f.eligibleNow ? 'Eligible now' : undefined),
    keep: (r) => r.eligibility.status === 'eligible',
    clear: { eligibleNow: false },
  },
  showCheck: {
    chip: (f) => (f.showCheck ? undefined : 'Without jobs to verify'),
    keep: (r) => r.eligibility.status !== 'check',
    clear: { showCheck: true },
  },
  remoteFromHome: {
    chip: (f) => (f.remoteFromHome ? 'Remote from where I live' : undefined),
    keep: ({ eligibility: { scope } }) => scope === 'home' || scope === 'worldwide',
    clear: { remoteFromHome: false },
  },
  remoteWorldwide: {
    chip: (f) => (f.remoteWorldwide ? 'Remote worldwide' : undefined),
    keep: (r) => r.eligibility.scope === 'worldwide',
    clear: { remoteWorldwide: false },
  },
  moving: {
    chip: (f) => (f.moving ? 'Relocation opportunities' : undefined),
    keep: (r) => r.eligibility.moves,
    clear: { moving: false },
  },
  text: {
    chip: (f) => (f.text.trim() ? `"${f.text.trim()}"` : undefined),
    keep: ({ job }, { filters }) => has(`${job.title} ${job.company} ${job.location}`, filters.text),
    clear: { text: '' },
  },
  title: {
    chip: (f) => (f.title.trim() ? `Title: ${f.title.trim()}` : undefined),
    keep: ({ job }, { filters }) => has(job.title, filters.title),
    clear: { title: '' },
  },
  company: {
    chip: (f) => (f.company.trim() ? `Company: ${f.company.trim()}` : undefined),
    keep: ({ job }, { filters }) => has(job.company, filters.company),
    clear: { company: '' },
  },
  country: {
    chip: (f) => (f.country ? (countryByCode(f.country)?.name ?? f.country) : undefined),
    keep: (r, { filters }) => inCountry(r, filters.country),
    clear: { country: '' },
  },
  city: {
    chip: (f) => (f.city.trim() ? `City: ${f.city.trim()}` : undefined),
    keep: ({ job }, { filters }) => has(job.location, filters.city),
    clear: { city: '' },
  },
  arrangements: {
    chip: (f) => (f.arrangements.length ? f.arrangements.map((a) => ARRANGEMENT_LABEL[a]).join(' or ') : undefined),
    keep: (r, { filters }) => filters.arrangements.includes(r.features.arrangement.kind),
    clear: { arrangements: [] },
  },
  salary: {
    chip: (f) =>
      f.salaryMin > 0 || f.salaryMax > 0 ? range('Salary', f.salaryMin, f.salaryMax, ` ${f.currency}`) : undefined,
    keep: (r, { filters }) => paysWithin(r, filters),
    clear: { salaryMin: 0, salaryMax: 0 },
  },
  years: {
    chip: (f) => (f.yearsMin > 0 || f.yearsMax > 0 ? range('Asks for', f.yearsMin, f.yearsMax, ' years') : undefined),
    // A posting that names no years has not ruled anyone out.
    keep: ({ features: { requiredYears } }, { filters: f }) =>
      requiredYears === undefined || (requiredYears >= f.yearsMin && (f.yearsMax === 0 || requiredYears <= f.yearsMax)),
    clear: { yearsMin: 0, yearsMax: 0 },
  },
  levels: {
    chip: (f) => (f.levels.length ? `Level: ${f.levels.join(', ')}` : undefined),
    keep: ({ features: { level } }, { filters }) => level !== undefined && filters.levels.includes(level),
    clear: { levels: [] },
  },
  employment: {
    chip: (f) => (f.employment.length ? f.employment.join(' or ') : undefined),
    keep: ({ features }, { filters }) => features.employment.some((type) => filters.employment.includes(type)),
    clear: { employment: [] },
  },
  visa: {
    chip: (f) => (f.visa ? 'Offers a visa' : undefined),
    keep: ({ features }) => features.visa.status === 'available',
    clear: { visa: false },
  },
  relocation: {
    chip: (f) => (f.relocation ? 'Helps with relocation' : undefined),
    keep: ({ features }) => features.relocation.status === 'available',
    clear: { relocation: false },
  },
  language: {
    chip: (f) => (f.language ? `Language: ${f.language}` : undefined),
    keep: ({ features }, { filters }) => {
      const asked = features.languages.filter((l) => l.required).map((l) => l.name);
      const written = features.writtenIn ?? 'English';
      return asked.length > 0 ? asked.includes(filters.language) : written === filters.language;
    },
    clear: { language: '' },
  },
  industry: {
    chip: (f) => (f.industry ? f.industry : undefined),
    keep: ({ features }, { filters }) => features.industries.includes(filters.industry),
    clear: { industry: '' },
  },
  skills: {
    chip: (f) => (f.skills.length ? `Asks for ${f.skills.join(', ')}` : undefined),
    keep: ({ features }, { filters }) =>
      filters.skills.every((skill) => features.hardSkills.some((name) => name.toLowerCase() === skill.toLowerCase())),
    clear: { skills: [] },
  },
  excludeWords: {
    chip: (f) => (f.excludeWords.length ? `Without ${f.excludeWords.join(', ')}` : undefined),
    keep: ({ features }, { filters }) => !filters.excludeWords.some((word) => word.trim() && has(features.text, word)),
    clear: { excludeWords: [] },
  },
  sources: {
    chip: (f) => (f.sources.length ? `From ${f.sources.map((id) => sourceInfo(id).name).join(', ')}` : undefined),
    keep: ({ job }, { filters }) =>
      filters.sources.includes(job.source) || !!job.alternates?.some((link) => filters.sources.includes(link.source)),
    clear: { sources: [] },
  },
  status: {
    chip: (f) => (f.status ? `Status: ${STATUS_LABEL[f.status]}` : undefined),
    keep: ({ job }, { filters, applications, saved }) =>
      (applications[job.id]?.status ?? (job.id in saved ? 'saved' : 'discovered')) === filters.status,
    clear: { status: '' },
  },
  posted: {
    chip: (f) =>
      f.posted === 'custom'
        ? `Posted ${[f.postedFrom && `from ${f.postedFrom}`, f.postedTo && `to ${f.postedTo}`].filter(Boolean).join(' ') || 'between dates'}`
        : f.posted
          ? POSTED[f.posted]
          : undefined,
    keep: (r, { filters, now }) => postedWithin(r, filters, now),
    clear: { posted: '', postedFrom: '', postedTo: '' },
  },
  hideApplied: {
    chip: (f) => (f.hideApplied ? 'Without jobs I applied to' : undefined),
    keep: ({ job }, { applications }) => {
      const application = applications[job.id];
      return !application || !wasSent(application);
    },
    clear: { hideApplied: false },
  },
};

export interface FilterChip {
  readonly id: string;
  readonly text: string;
  readonly clear: Partial<Filters>;
}

export const activeFilters = (filters: Filters): FilterChip[] =>
  Object.entries(FILTER_RULES).flatMap(([id, rule]) => {
    const text = rule.chip(filters);
    return text ? [{ id, text, clear: rule.clear }] : [];
  });

/** Why a job is not in the list. Every hidden job has exactly one reason, so the numbers add up. */
export type HiddenBy = 'excluded-word' | 'dismissed' | 'not-open' | 'below-score' | 'filter';

/** The rules that are switched on, looked up once per list instead of once per job. */
const activeRules = (filters: Filters): FilterRule[] =>
  Object.values(FILTER_RULES).filter((rule) => rule.chip(filters) !== undefined);

/** Returns the check for one list. The first reason in this order counts; undefined means that the job is shown. */
export function hiddenCheck(context: FilterContext): (result: ScoredJob) => HiddenBy | undefined {
  const { filters, saved, applications } = context;
  const rules = activeRules(filters);
  const dismissed = new Set(filters.hideDismissed ? context.dismissed : []);
  return (result) => {
    const { id } = result.job;
    if (result.excluded) return 'excluded-word';
    if (filters.savedOnly) return id in saved ? undefined : 'filter';
    if (dismissed.has(id) || (filters.hideRejected && applications[id]?.status === 'rejected')) return 'dismissed';
    if (result.blocked && !filters.showBlocked) return 'not-open';
    if (result.score < filters.minScore) return 'below-score';
    return rules.every((rule) => rule.keep(result, context)) ? undefined : 'filter';
  };
}

const share = ({ mandatory, matchedSkills, missingSkills }: ScoredJob): number =>
  mandatory.total > 0
    ? mandatory.have / mandatory.total
    : matchedSkills.length / Math.max(1, matchedSkills.length + missingSkills.length);
const points = (result: ScoredJob, rule: string): number => result.breakdown.find((r) => r.rule === rule)?.points ?? 0;
const byDate = (a: ScoredJob, b: ScoredJob): number => (b.job.postedAt ?? '').localeCompare(a.job.postedAt ?? '');

/** Results come sorted by score; the other orders fall back to it, because sorting is stable. */
const COMPARE: Readonly<Record<Exclude<Sort, 'score'>, (a: ScoredJob, b: ScoredJob) => number>> = {
  newest: byDate,
  // Jobs without a salary go last. Amounts of different currencies are only grouped, never ranked against each other.
  salary: (a, b) => {
    const [x, y] = [a.features.salary, b.features.salary];
    if (!x || !y) return Number(!x) - Number(!y);
    return (x.currency ?? '').localeCompare(y.currency ?? '') || y.yearlyMax - x.yearlyMax;
  },
  coverage: (a, b) => share(b) - share(a),
  place: (a, b) => points(b, 'place') - points(a, 'place'),
};

export const sortResults = (results: readonly ScoredJob[], sort: Sort): ScoredJob[] =>
  sort === 'score' ? [...results] : [...results].sort(COMPARE[sort]);
