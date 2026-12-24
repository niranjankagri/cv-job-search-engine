/**
 * What the user seems to prefer, read from their own choices: feedback, saved and dismissed jobs, applications and the
 * companies they follow. Every finding is a signal with a reason that can be read, switched off or forgotten.
 *
 * Signals only change the order of the list, by a limited number of points. They never change a score, never hide a job,
 * and never lift a job the person cannot take above one they can.
 */
import { countryByCode } from '../knowledge/places';
import type { Job, Profile, ScoredJob } from '../model/types';
import { wasSent, type Applications } from '../tracker/application';
import { companyOf, factsOf, roleOf, type Feedback, type JobFacts } from './feedback';

export type SignalKind = 'role' | 'company' | 'place' | 'level' | 'industry' | 'salary' | 'sponsorship';

export interface Signal {
  readonly id: string;
  readonly kind: SignalKind;
  readonly value: string;
  /** "Jobs at Acme". */
  readonly label: string;
  /** Points: above zero moves jobs up, below zero down. */
  readonly weight: number;
  /** "you saved 2 and applied to 1 like this". */
  readonly because: string;
}

export interface Choices {
  readonly feedback: Readonly<Record<string, Feedback>>;
  readonly saved: Readonly<Record<string, Job>>;
  readonly applications: Applications;
  /** Dismissed jobs that are still known. */
  readonly dismissed: readonly Job[];
  readonly followedCompanies: readonly string[];
  readonly profile?: Profile;
}

/** How many points all signals together may move a job. */
export const STRENGTHS = { light: 5, normal: 10, strong: 15 } as const;
export type Strength = keyof typeof STRENGTHS;

/** One silent choice can be chance; this many points of evidence are a preference. */
const ENOUGH = 2;
const MOST = 6;

const place = (value: string): string =>
  value === 'remote' ? 'Remote jobs' : `Jobs in ${countryByCode(value)?.name ?? value}`;
const amount = (value: number): string => value.toLocaleString('en-GB');

type Act = 'saved' | 'applied to' | 'dismissed' | 'called relevant' | 'called unsuitable' | 'follow';

interface Evidence {
  readonly kind: SignalKind;
  readonly value: string;
  readonly label: string;
  points: number;
  readonly acts: Map<Act, number>;
}

class Ledger {
  private readonly entries = new Map<string, Evidence>();

  add(kind: SignalKind, value: string, label: string, points: number, act: Act): void {
    if (!value) return;
    const id = `${kind}:${value}`;
    const entry = this.entries.get(id) ?? { kind, value, label, points: 0, acts: new Map<Act, number>() };
    entry.points += points;
    entry.acts.set(act, (entry.acts.get(act) ?? 0) + 1);
    this.entries.set(id, entry);
  }

  /** A liked job speaks for its role, place and industry; its company only a little: one job is not a company. */
  like(facts: JobFacts, points: number, act: Act): void {
    this.add('role', facts.role, `Roles like "${facts.title}"`, points, act);
    this.add('company', companyOf(facts.company), `Jobs at ${facts.company}`, points / 2, act);
    for (const value of facts.places) this.add('place', value, place(value), points / 2, act);
    for (const value of facts.industries.slice(0, 2))
      this.add('industry', value, `Industry: ${value}`, points / 2, act);
  }

  signals(): Signal[] {
    return [...this.entries]
      .filter(([, entry]) => Math.abs(entry.points) >= ENOUGH)
      .map(([id, { kind, value, label, points, acts }]) => ({
        id,
        kind,
        value,
        label,
        weight: Math.max(-MOST, Math.min(MOST, Math.round(points))),
        because: acts.has('follow')
          ? 'you follow this company'
          : `you ${[...acts].map(([act, count]) => `${act} ${count}`).join(', ')}`,
      }))
      .sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight) || a.label.localeCompare(b.label));
  }
}

export function learn({ feedback, saved, applications, dismissed, followedCompanies, profile }: Choices): Signal[] {
  const ledger = new Ledger();
  const own = new Set(profile?.titles.map(roleOf));
  for (const job of Object.values(saved)) ledger.like(factsOf(job), 1, 'saved');
  for (const application of Object.values(applications))
    if (wasSent(application)) ledger.like(factsOf(application.job), 2, 'applied to');
  for (const name of followedCompanies) ledger.add('company', companyOf(name), `Jobs at ${name}`, 3, 'follow');
  for (const job of dismissed) {
    // Said in words below, when the user gave a reason.
    if (feedback[job.id]) continue;
    const facts = factsOf(job);
    if (!own.has(facts.role)) ledger.add('role', facts.role, `Roles like "${facts.title}"`, -0.7, 'dismissed');
  }

  const floors = new Map<string, { yearlyMax: number; count: number }>();
  for (const { kind, facts } of Object.values(feedback)) {
    const against = 'called unsuitable';
    if (kind === 'relevant') ledger.like(facts, 3, 'called relevant');
    // Not against the person's own profession: that comes from their profile.
    if (kind === 'irrelevant-role' && !own.has(facts.role))
      ledger.add('role', facts.role, `Roles like "${facts.title}"`, -4, against);
    if (kind === 'wrong-location')
      for (const value of facts.places) ledger.add('place', value, place(value), -3, against);
    if (kind === 'wrong-seniority' && facts.level)
      ledger.add('level', facts.level, `Jobs at ${facts.level} level`, -3, against);
    if (kind === 'company') ledger.add('company', companyOf(facts.company), `Jobs at ${facts.company}`, -MOST, against);
    if (kind === 'no-sponsorship')
      ledger.add('sponsorship', 'none', 'Jobs abroad that do not offer a visa', -3, against);
    if (kind === 'salary-low' && facts.currency && facts.yearlyMax) {
      const before = floors.get(facts.currency);
      floors.set(facts.currency, {
        yearlyMax: Math.max(before?.yearlyMax ?? 0, facts.yearlyMax),
        count: (before?.count ?? 0) + 1,
      });
    }
  }
  const salaries = [...floors].map(([currency, { yearlyMax, count }]): Signal => ({
    id: `salary:${currency}`,
    kind: 'salary',
    value: `${currency} ${yearlyMax}`,
    label: `Up to ${amount(yearlyMax)} ${currency} a year`,
    weight: -4,
    because: `you called ${count} salar${count === 1 ? 'y' : 'ies'} too low`,
  }));
  return [...ledger.signals(), ...salaries];
}

function applies({ kind, value }: Signal, facts: JobFacts, { eligibility, features }: ScoredJob): boolean {
  switch (kind) {
    case 'role':
      return facts.role === value;
    case 'company':
      return companyOf(facts.company) === value;
    case 'place':
      return facts.places.includes(value);
    case 'level':
      return facts.level === value;
    case 'industry':
      return facts.industries.includes(value);
    case 'sponsorship':
      return eligibility.abroad && features.visa.status !== 'available';
    case 'salary': {
      const [currency, floor] = value.split(' ');
      return facts.currency === currency && facts.yearlyMax !== undefined && facts.yearlyMax <= Number(floor);
    }
  }
}

/** The results with the reasons for their new place, in the new order. Scores stay as they are. */
export function personalise(results: readonly ScoredJob[], signals: readonly Signal[], max: number): ScoredJob[] {
  if (signals.length === 0) return [...results];
  const rated = results.map((result) => {
    const facts = factsOf(result.job);
    const found = signals.filter((signal) => applies(signal, facts, result));
    const sum = found.reduce((total, { weight }) => total + weight, 0);
    // Being liked does not lift a job that is ruled out, or that has to be verified first.
    const open = !result.blocked && result.eligibility.status !== 'check';
    const points = Math.max(-max, Math.min(open ? max : 0, sum));
    return points === 0
      ? result
      : { ...result, preference: { points, reasons: found.map(({ label, because }) => `${label}: ${because}`) } };
  });
  const rank = (r: ScoredJob): number => r.score + (r.preference?.points ?? 0);
  return rated.sort((a, b) => Number(a.blocked) - Number(b.blocked) || rank(b) - rank(a));
}
