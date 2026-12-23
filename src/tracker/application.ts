/**
 * One application and what can happen to it. All changes go through the functions here, which keep the history, so
 * the tracker, the dashboard and the exports agree on what happened when. The job is stored whole: the application
 * stays readable after the posting is gone.
 */
import type { Job } from '../model/types';

export const APPLICATION_STATUSES = [
  'discovered',
  'saved',
  'preparing',
  'applied',
  'assessment',
  'interview-scheduled',
  'interview-completed',
  'offer',
  'accepted',
  'rejected',
  'withdrawn',
  'archived',
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const STATUS_LABEL: Readonly<Record<ApplicationStatus, string>> = {
  discovered: 'Discovered',
  saved: 'Saved',
  preparing: 'Preparing application',
  applied: 'Applied',
  assessment: 'Assessment',
  'interview-scheduled': 'Interview scheduled',
  'interview-completed': 'Interview completed',
  offer: 'Offer received',
  accepted: 'Accepted',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
  archived: 'Archived',
};

/** Statuses that are only reached by having applied. */
const AFTER_APPLYING: readonly ApplicationStatus[] = [
  'applied',
  'assessment',
  'interview-scheduled',
  'interview-completed',
  'offer',
  'accepted',
  'rejected',
];
const CLOSED: readonly ApplicationStatus[] = ['accepted', 'rejected', 'withdrawn', 'archived'];
export const isClosed = (status: ApplicationStatus): boolean => CLOSED.includes(status);

export interface StatusChange {
  readonly status: ApplicationStatus;
  /** ISO date-time. */
  readonly at: string;
}

/** What the user can write down. Dates are "2026-12-31", interview times "2026-12-31T10:00". */
export interface ApplicationFields {
  readonly appliedOn?: string;
  readonly recruiter?: string;
  readonly salaryExpectation?: string;
  readonly interviews?: readonly string[];
  readonly followUpOn?: string;
  readonly notes?: string;
  readonly resumeVersion?: string;
  readonly letterVersion?: string;
  readonly feedback?: string;
}

export interface Application extends ApplicationFields {
  /** The job's id. */
  readonly id: string;
  readonly job: Job;
  readonly status: ApplicationStatus;
  readonly history: readonly StatusChange[];
}

export type Applications = Readonly<Record<string, Application>>;

export const day = (date: Date): string => date.toISOString().slice(0, 10);

export function startApplication(job: Job, status: ApplicationStatus, now: Date): Application {
  return changeStatus({ id: job.id, job, status, history: [] }, status, now);
}

/** Moves to a status and writes it into the history. The first "applied" also sets the application date. */
export function changeStatus(application: Application, status: ApplicationStatus, now: Date): Application {
  if (application.history.length > 0 && application.status === status) return application;
  const appliedOn = application.appliedOn ?? (AFTER_APPLYING.includes(status) ? day(now) : undefined);
  return {
    ...application,
    status,
    history: [...application.history, { status, at: now.toISOString() }],
    ...(appliedOn ? { appliedOn } : {}),
  };
}

export function editApplication(application: Application, change: ApplicationFields): Application {
  const merged = { ...application, ...change };
  // An emptied field is removed, so "has notes" is a simple question.
  return Object.fromEntries(
    Object.entries(merged).filter(
      ([, value]) => value !== undefined && value !== '' && !(Array.isArray(value) && value.length === 0),
    ),
  ) as unknown as Application;
}

/** Was the application sent, whatever its status is now? */
export const wasSent = (application: Application): boolean =>
  !!application.appliedOn || application.history.some((change) => AFTER_APPLYING.includes(change.status));

export const everHad = (application: Application, ...statuses: ApplicationStatus[]): boolean =>
  application.history.some((change) => statuses.includes(change.status));

const key = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** Applications already sent to the same company, those for the same title first: shown before applying again. */
export function earlierApplications(applications: Applications, job: Job): Application[] {
  const company = key(job.company);
  if (!company) return [];
  const same = (application: Application) => key(application.job.title) === key(job.title);
  return Object.values(applications)
    .filter((a) => a.id !== job.id && wasSent(a) && key(a.job.company) === company)
    .sort((a, b) => Number(same(b)) - Number(same(a)));
}

export interface Reminder {
  readonly application: Application;
  readonly kind: 'interview' | 'follow-up';
  readonly at: string;
  readonly overdue: boolean;
}

/** Interviews from today on, and follow-ups up to `days` ahead or missed, soonest first. */
export function reminders(applications: Applications, now: Date, days = 14): Reminder[] {
  const today = day(now);
  const until = day(new Date(now.getTime() + days * 86_400_000));
  return Object.values(applications)
    .filter((application) => !isClosed(application.status))
    .flatMap((application): Reminder[] => [
      ...(application.interviews ?? [])
        .filter((at) => at.slice(0, 10) >= today && at.slice(0, 10) <= until)
        .map((at) => ({ application, kind: 'interview' as const, at, overdue: false })),
      ...(application.followUpOn && application.followUpOn <= until
        ? [
            {
              application,
              kind: 'follow-up' as const,
              at: application.followUpOn,
              overdue: application.followUpOn < today,
            },
          ]
        : []),
    ])
    .sort((a, b) => a.at.localeCompare(b.at));
}

export interface ManualJob {
  readonly title: string;
  readonly company: string;
  readonly url?: string;
  readonly location?: string;
  readonly description?: string;
}

/** A job the user found elsewhere. */
export function manualJob(entry: ManualJob, now: Date): Job {
  return {
    id: `manual:${now.getTime()}`,
    source: 'manual',
    title: entry.title.trim(),
    company: entry.company.trim(),
    url: entry.url?.trim() ?? '',
    location: entry.location?.trim() ?? '',
    remote: /\bremote\b/i.test(entry.location ?? ''),
    description: entry.description?.trim() ?? '',
    tags: [],
  };
}
