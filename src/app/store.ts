/**
 * App state with change notification (observer pattern). Components read the state, call `update`, and the
 * page re-renders the parts that listen. State changes are plain object copies, so a listener can compare the old
 * and new value of the part it shows.
 */
import type { ServerInfo } from '../jobs/relay';
import type { HealthByName } from '../jobs/source-health';
import type { SourceOutcome } from '../jobs/search-service';
import type { LetterOptions } from '../letter/letter';
import type { BoardId, CompanyBoard, Job, Profile, ScoredJob } from '../model/types';
import type { JobTarget } from '../resume/requirement';
import type { Feedback } from '../recommend/feedback';
import type { Resume } from '../resume/resume';
import type { TailoredResume } from '../resume/tailor';
import type { TemplateId } from '../resume/templates';
import type { Applications } from '../tracker/application';
import type { StoredDocument } from './documents';
import type { ApplicationDatasetId } from '../insights/datasets';
import type { Range } from '../insights/statistics';
import { activeFilters, hiddenCheck, sortResults, type FilterContext, type Filters, type HiddenBy } from './filters';
import type { Settings } from './settings';
import type { InterviewNotes, NamedProfile, SearchPreset, SeenJobs } from './storage';

export { DEFAULT_FILTERS, type Filters } from './filters';

/** The pages of the app. "cv" is the start page: the two ways to begin. */
export const STEPS = [
  'dashboard',
  'cv',
  'profile',
  'results',
  'saved',
  'tracker',
  'resume',
  'letter',
  'interview',
  'settings',
] as const;
export type Step = (typeof STEPS)[number];

/** The resume being written: for which job, what was tailored, and the current (edited) text. */
export interface ResumeDraft extends TailoredResume {
  readonly target: JobTarget;
  /** The CV before tailoring, to compare with. */
  readonly original: Resume;
  readonly template: TemplateId;
  /** Changed by the user since it was written or last saved: must not get lost. */
  readonly edited: boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  /** Goes up when the app changes the resume (not when the user types), so the page knows to rebuild the editor. */
  readonly revision: number;
}

export interface LetterDraft {
  readonly target: JobTarget;
  readonly location?: string;
  readonly options: LetterOptions;
  readonly text: string;
  readonly hints: readonly string[];
  readonly edited: boolean;
  readonly revision: number;
}

/** The job an interview is prepared for; an empty target is the profile's role in general. */
export interface InterviewFor {
  readonly key: string;
  readonly target: JobTarget;
}

export interface Status {
  readonly kind: 'idle' | 'busy' | 'error';
  readonly message: string;
  /** Takes back what the message is about. */
  readonly undo?: () => void;
}

/** A search that is still running. */
export interface SearchProgress {
  readonly answered: number;
  readonly total: number;
  readonly waiting: readonly string[];
}

export interface AppState {
  readonly step: Step;
  readonly profile?: Profile;
  readonly profiles: readonly NamedProfile[];
  readonly sources: readonly BoardId[];
  readonly companies: readonly CompanyBoard[];
  readonly status: Status;
  readonly search?: SearchProgress;
  /** When the last search ran, also in an earlier visit. */
  readonly searchedAt?: string;
  readonly jobs: readonly Job[];
  /** Jobs that the last search found for the first time. */
  readonly fresh: ReadonlySet<string>;
  readonly seen: SeenJobs;
  readonly results: readonly ScoredJob[];
  readonly outcomes: readonly SourceOutcome[];
  readonly health: HealthByName;
  readonly filters: Filters;
  /** The filters before a dashboard number was opened or the filters were cleared, to go back to. */
  readonly previousFilters?: Filters;
  /** Applications opened from the dashboard. */
  readonly applicationSet?: { readonly id: ApplicationDatasetId; readonly range: Range };
  readonly presets: readonly SearchPreset[];
  readonly saved: Readonly<Record<string, Job>>;
  readonly dismissed: readonly string[];
  /** What the user said about jobs, by job id. */
  readonly feedback: Readonly<Record<string, Feedback>>;
  readonly mutedSignals: readonly string[];
  /** When each kind of report was last opened. */
  readonly reports: Readonly<Record<string, string>>;
  /** Jobs to put side by side, for this visit. */
  readonly compared: readonly string[];
  readonly applications: Applications;
  readonly settings: Settings;
  readonly documents: readonly StoredDocument[];
  /** The CV as read. In memory only, unless the user chose to keep documents. */
  readonly cvText?: string;
  readonly resume?: ResumeDraft;
  readonly letter?: LetterDraft;
  readonly interview?: InterviewFor;
  readonly interviewNotes: Readonly<Record<string, InterviewNotes>>;
  /** A job the user wants a resume for, given before the CV: written as soon as the CV is read. In memory only. */
  readonly pendingTarget?: JobTarget;
  /** The app's server, once it has answered; without one the page does everything itself. */
  readonly server?: ServerInfo;
  /** There is a server, but it has not answered yet (a free one sleeps when nobody uses it). */
  readonly serverWaking: boolean;
  /** Lets the user use the server's language model. */
  readonly accessCode: string;
  /** A language model is switched on and ready to use. */
  readonly assistantReady: boolean;
}

type Listener = (state: AppState, previous: AppState) => void;

export class Store {
  private listeners: Listener[] = [];

  constructor(private state: AppState) {}

  get(): AppState {
    return this.state;
  }

  update(change: Partial<AppState> | ((state: AppState) => Partial<AppState>)): void {
    const previous = this.state;
    const patch = typeof change === 'function' ? change(previous) : change;
    this.state = { ...previous, ...patch };
    for (const listener of this.listeners) listener(this.state, previous);
  }

  /** Replaces the whole state. `update` merges, so it cannot remove a field such as the profile. */
  replace(state: AppState): void {
    const previous = this.state;
    this.state = state;
    for (const listener of this.listeners) listener(this.state, previous);
  }

  subscribe(listener: Listener): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }
}

const contextOf = (state: AppState, now: Date): FilterContext => ({
  filters: state.filters,
  saved: state.saved,
  applications: state.applications,
  dismissed: state.dismissed,
  fresh: state.fresh,
  seen: state.seen,
  now,
});

export interface ResultCounts {
  readonly total: number;
  readonly shown: number;
  readonly hidden: Readonly<Record<HiddenBy, number>>;
}

/** The jobs to show under the current filters, in the chosen order, and why the others are hidden. */
export function filterResults(state: AppState, now = new Date()): { visible: ScoredJob[]; counts: ResultCounts } {
  const hidden: Record<HiddenBy, number> = {
    'excluded-word': 0,
    dismissed: 0,
    'not-open': 0,
    'below-score': 0,
    filter: 0,
  };
  const check = hiddenCheck(contextOf(state, now));
  const shown = state.results.filter((result) => {
    const reason = check(result);
    if (reason) hidden[reason] += 1;
    return !reason;
  });
  return {
    visible: sortResults(shown, state.filters.sort),
    counts: { total: state.results.length, shown: shown.length, hidden },
  };
}

/** For each active filter: how many more jobs there would be without it. */
export function filterImpact(state: AppState, now = new Date()): Readonly<Record<string, number>> {
  const count = (filters: Filters): number => {
    const check = hiddenCheck(contextOf({ ...state, filters }, now));
    return state.results.reduce((sum, result) => sum + (check(result) ? 0 : 1), 0);
  };
  const active = activeFilters(state.filters);
  if (active.length === 0) return {};
  const shown = count(state.filters);
  return Object.fromEntries(active.map(({ id, clear }) => [id, count({ ...state.filters, ...clear }) - shown]));
}

/** shown + all hidden = total. */
export const countResults = (state: AppState, now?: Date): ResultCounts => filterResults(state, now).counts;
export const visibleResults = (state: AppState, now?: Date): ScoredJob[] => filterResults(state, now).visible;
