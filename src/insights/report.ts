/**
 * Weekly and monthly report, counted when it is opened from the jobs and applications in this browser. Pure functions:
 * a part without enough data says so instead of showing a guess.
 */
import { ELIGIBILITY_LABEL } from '../match/eligibility';
import type { ScoredJob } from '../model/types';
import type { TextBlock } from '../resume/blocks';
import { day, everHad, wasSent, type Applications } from '../tracker/application';
import { byCountry, relevant, skillDemand, skillGaps } from './statistics';

export const PERIODS = {
  week: { label: 'Weekly report', days: 7 },
  month: { label: 'Monthly report', days: 30 },
} as const;
export type Period = keyof typeof PERIODS;

export interface ReportRow {
  readonly item: string;
  readonly detail: string;
  readonly value: string | number;
}

export interface ReportSection {
  readonly id: string;
  readonly title: string;
  readonly note?: string;
  /** Headings of item, detail and value. */
  readonly columns: readonly [string, string, string];
  readonly rows: readonly ReportRow[];
  /** Said when there are no rows. */
  readonly empty: string;
}

export interface Report {
  readonly period: Period;
  readonly title: string;
  readonly from: string;
  readonly to: string;
  readonly sections: readonly ReportSection[];
}

export interface ReportInput {
  readonly results: readonly ScoredJob[];
  /** When each job was first seen. */
  readonly seen: Readonly<Record<string, string>>;
  readonly applications: Applications;
  readonly now: Date;
}

const DAY = 86_400_000;
const MAX = 10;
/** Fewer jobs than this say nothing about a trend. */
const ENOUGH_FOR_TREND = 10;

const percent = (part: number, whole: number): string =>
  whole > 0 ? `${Math.round((100 * part) / whole)}%` : 'none yet';
const plural = (count: number, one: string): string => `${count} ${one}${count === 1 ? '' : 's'}`;
const jobRow = (r: ScoredJob): ReportRow => ({
  item: r.job.title,
  detail: `${r.job.company}, ${ELIGIBILITY_LABEL[r.eligibility.status].toLowerCase()}`,
  value: r.score,
});

/** Skills that a clearly larger share of the new jobs asks for than of the earlier ones. */
function emerging(fresh: readonly ScoredJob[], earlier: readonly ScoredJob[]): ReportRow[] {
  if (fresh.length < ENOUGH_FOR_TREND || earlier.length < ENOUGH_FOR_TREND) return [];
  const before = new Map(skillDemand(earlier).map((s) => [s.label, s.count / earlier.length]));
  return skillDemand(fresh)
    .map(({ label, count }) => ({ label, count, now: count / fresh.length, then: before.get(label) ?? 0 }))
    .filter(({ count, now, then }) => count >= 3 && now - then >= 0.05)
    .sort((a, b) => b.now - b.then - (a.now - a.then))
    .slice(0, MAX)
    .map(({ label, now, then }) => ({
      item: label,
      detail: `${percent(now, 1)} of the new jobs, ${percent(then, 1)} of the earlier ones`,
      value: `+${Math.round(100 * (now - then))} points`,
    }));
}

export function buildReport(period: Period, { results, seen, applications, now }: ReportInput): Report {
  const { days, label } = PERIODS[period];
  const start = new Date(now.getTime() - days * DAY);
  const since = start.toISOString();
  const isNew = (r: ScoredJob) => (seen[r.job.id] ?? now.toISOString()) >= since;
  const usable = results.filter((r) => !r.excluded);
  const fresh = usable.filter(isNew);
  const earlier = usable.filter((r) => !isNew(r));
  const matching = relevant(fresh);
  const best = matching.filter((r) => r.score >= 50).sort((a, b) => b.score - a.score);
  const remote = matching.filter((r) => r.eligibility.scope === 'worldwide' || r.eligibility.scope === 'home');
  const sponsored = matching.filter((r) => r.features.visa.status === 'available');

  const known = new Set(earlier.map((r) => r.job.company.toLowerCase()));
  const companies = new Map<string, ScoredJob[]>();
  for (const r of fresh) {
    const name = r.job.company.trim();
    if (name && !known.has(name.toLowerCase())) companies.set(name, [...(companies.get(name) ?? []), r]);
  }

  const sent = Object.values(applications).filter(wasSent);
  const sentNow = sent.filter((a) => (a.appliedOn ?? '') >= day(start));
  const interviewed = (list: typeof sent) =>
    list.filter((a) => everHad(a, 'interview-scheduled', 'interview-completed', 'offer', 'accepted')).length;
  const demand = skillDemand(matching);
  const count = (items: readonly { label: string; count: number }[], of: number): ReportRow[] =>
    items.slice(0, MAX).map((s) => ({ item: s.label, detail: percent(s.count, of), value: s.count }));
  const noJobs = 'No matching jobs were found for the first time in this period.';

  const sections: ReportSection[] = [
    {
      id: 'summary',
      title: 'At a glance',
      columns: ['What', 'Detail', 'Number'],
      rows: [
        {
          item: 'Jobs found for the first time',
          detail: `${matching.length} of them match and are open to you`,
          value: fresh.length,
        },
        { item: 'Good matches', detail: 'A score of 50 or more, not ruled out for you', value: best.length },
        { item: 'Applications sent', detail: `${sent.length} in all`, value: sentNow.length },
        {
          item: 'Interview conversion',
          detail: `${interviewed(sent)} of all ${plural(sent.length, 'application')} led to an interview`,
          value: percent(interviewed(sent), sent.length),
        },
      ],
      empty: '',
    },
    {
      id: 'best',
      title: 'Best opportunities',
      columns: ['Job', 'Company and eligibility', 'Score'],
      rows: best.slice(0, MAX).map(jobRow),
      empty: noJobs,
    },
    {
      id: 'companies',
      title: 'Newly discovered companies',
      columns: ['Company', 'Jobs', 'Best score'],
      rows: [...companies]
        .map(([item, jobs]) => ({
          item,
          detail: plural(jobs.length, 'job'),
          value: Math.max(...jobs.map((r) => r.score)),
        }))
        .sort((a, b) => b.value - a.value)
        .slice(0, MAX),
      empty: 'No company appeared for the first time in this period.',
    },
    {
      id: 'applications',
      title: 'Applications submitted',
      columns: ['Job', 'Company', 'Date'],
      rows: sentNow
        .sort((a, b) => (b.appliedOn ?? '').localeCompare(a.appliedOn ?? ''))
        .map((a) => ({ item: a.job.title, detail: a.job.company, value: a.appliedOn ?? '' })),
      empty: 'No applications were sent in this period.',
    },
    {
      id: 'skills',
      title: 'Frequently requested skills',
      note: 'In matching jobs found in this period.',
      columns: ['Skill', 'Share of the jobs', 'Jobs'],
      rows: count(demand, matching.length),
      empty: noJobs,
    },
    {
      id: 'missing',
      title: 'Missing mandatory skills',
      note: 'Required by matching jobs and not in your profile.',
      columns: ['Skill', 'Share of the jobs', 'Jobs'],
      rows: count(
        demand
          .filter((s) => s.lackingMandatory > 0)
          .map((s) => ({ label: s.label, count: s.lackingMandatory }))
          .sort((a, b) => b.count - a.count),
        matching.length,
      ),
      empty: matching.length ? 'You have every skill that these jobs require.' : noJobs,
    },
    {
      id: 'emerging',
      title: 'Emerging technologies',
      note: 'Skills that new jobs ask for more often than the jobs from before.',
      columns: ['Skill', 'Share', 'Change'],
      rows: emerging(matching, relevant(earlier)),
      empty:
        matching.length < ENOUGH_FOR_TREND || relevant(earlier).length < ENOUGH_FOR_TREND
          ? `Needs at least ${ENOUGH_FOR_TREND} matching jobs in this period and as many from before.`
          : 'No skill is asked for clearly more often than before.',
    },
    {
      id: 'learning',
      title: 'Recommended learning priorities',
      note: 'From all matching jobs, also earlier ones. "Required" counts double.',
      columns: ['Skill', 'Asked for by', 'Priority'],
      rows: skillGaps(usable)
        .filter((gap) => gap.priority !== 'low')
        .slice(0, 5)
        .map((gap) => ({
          item: gap.label,
          detail: `${plural(gap.count, 'job')}, required in ${gap.mandatory}`,
          value: gap.priority,
        })),
      empty: 'Nothing that is often asked for is missing.',
    },
    {
      id: 'countries',
      title: 'Opportunities by country',
      columns: ['Country', 'Share of the jobs', 'Jobs'],
      rows: count(byCountry(matching), matching.length),
      empty: noJobs,
    },
    {
      id: 'remote',
      title: 'Remote opportunities',
      note: 'Open worldwide or to the country you live in.',
      columns: ['Job', 'Company and eligibility', 'Score'],
      rows: remote.slice(0, MAX).map(jobRow),
      empty: 'No remote job that is open to you was found in this period.',
    },
    {
      id: 'visa',
      title: 'Visa sponsorship opportunities',
      note: 'Only postings that say they sponsor a visa.',
      columns: ['Job', 'Company and eligibility', 'Score'],
      rows: sponsored.slice(0, MAX).map(jobRow),
      empty: 'No matching job in this period offers a visa in its text.',
    },
  ];
  return { period, title: label, from: day(start), to: day(now), sections };
}

/** A cell for a spreadsheet. Text that would start a formula there is marked as text: titles come from other sites. */
const cell = (value: string | number): string => {
  const text = typeof value === 'string' && /^[=+\-@\t\r]/.test(value) ? `'${value}` : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export function reportToCsv({ title, from, to, sections }: Report): string {
  const lines: (string | number)[][] = [
    ['Section', 'Item', 'Detail', 'Value'],
    [title, 'Period', `${from} to ${to}`, ''],
    ...sections.flatMap((s) => s.rows.map((row) => [s.title, row.item, row.detail, row.value])),
  ];
  // The mark at the start tells Excel that the text is UTF-8.
  return `\uFEFF${lines.map((line) => line.map(cell).join(',')).join('\r\n')}\r\n`;
}

export const reportToBlocks = ({ title, from, to, sections }: Report): TextBlock[] => [
  { kind: 'title', text: title },
  { kind: 'subtitle', text: `${from} to ${to}` },
  ...sections.flatMap((s): TextBlock[] => [
    { kind: 'heading', text: s.title },
    ...(s.note ? [{ kind: 'detail' as const, text: s.note }] : []),
    ...(s.rows.length
      ? s.rows.map((r) => ({
          kind: 'bullet' as const,
          text: `${r.item}: ${r.value}${r.detail ? ` (${r.detail})` : ''}`,
        }))
      : [{ kind: 'text' as const, text: s.empty }]),
  ]),
];
