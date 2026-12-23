/**
 * App state with change notification (observer pattern). Components read the state, call `update`, and the
 * page re-renders the parts that listen. State changes are plain object copies, so a listener can compare the old
 * and new value of the part it shows.
 */
import type { SourceOutcome } from '../jobs/search-service';
import type { Job, Profile, ScoredJob, SourceId } from '../model/types';
import type { JobTarget } from '../resume/requirement';
import type { TailoredResume } from '../resume/tailor';

export type Step = 'cv' | 'profile' | 'results' | 'resume';

/** The resume being written: for which job, what was tailored, and the current (edited) text. */
export interface ResumeDraft extends TailoredResume {
  readonly target: JobTarget;
  /** Goes up when the app changes the resume (not when the user types), so the page knows to rebuild the editor. */
  readonly revision: number;
}

export interface Filters {
  readonly minScore: number;
  readonly remoteOnly: boolean;
  /** Also show jobs the person cannot take (wrong country, on-site when remote only). */
  readonly showBlocked: boolean;
  readonly savedOnly: boolean;
  readonly text: string;
  readonly sort: 'score' | 'newest';
}

export const DEFAULT_FILTERS: Filters = {
  minScore: 30,
  remoteOnly: false,
  showBlocked: false,
  savedOnly: false,
  text: '',
  sort: 'score',
};

export interface Status {
  readonly kind: 'idle' | 'busy' | 'error';
  readonly message: string;
}

export interface AppState {
  readonly step: Step;
  readonly profile?: Profile;
  readonly sources: readonly SourceId[];
  readonly status: Status;
  readonly jobs: readonly Job[];
  readonly results: readonly ScoredJob[];
  readonly outcomes: readonly SourceOutcome[];
  readonly filters: Filters;
  readonly saved: Readonly<Record<string, Job>>;
  /** The CV as read. In memory only, never stored: after a reload a new resume needs the CV again. */
  readonly cvText?: string;
  readonly resume?: ResumeDraft;
  /** A job the user wants a resume for, given before the CV: written as soon as the CV is read. In memory only. */
  readonly pendingTarget?: JobTarget;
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

/** Why a job is not in the list. Every hidden job has exactly one reason, so the numbers add up. */
export type HiddenBy = 'excluded-word' | 'not-open' | 'below-score' | 'filter';

/** Undefined when the job is shown. The first reason in this order counts. */
export function hiddenBy(
  result: ScoredJob,
  { filters, saved }: Pick<AppState, 'filters' | 'saved'>,
): HiddenBy | undefined {
  if (result.excluded) return 'excluded-word';
  if (filters.savedOnly) return result.job.id in saved ? undefined : 'filter';
  if (result.blocked && !filters.showBlocked) return 'not-open';
  if (result.score < filters.minScore) return 'below-score';
  if (filters.remoteOnly && result.features.arrangement.kind !== 'remote') return 'filter';
  const text = filters.text.trim().toLowerCase();
  const { title, company, location } = result.job;
  return text && !`${title} ${company} ${location}`.toLowerCase().includes(text) ? 'filter' : undefined;
}

export interface ResultCounts {
  readonly total: number;
  readonly shown: number;
  readonly hidden: Readonly<Record<HiddenBy, number>>;
}

/** shown + all hidden = total. */
export function countResults(state: AppState): ResultCounts {
  const hidden: Record<HiddenBy, number> = { 'excluded-word': 0, 'not-open': 0, 'below-score': 0, filter: 0 };
  let shown = 0;
  for (const result of state.results) {
    const reason = hiddenBy(result, state);
    if (reason) hidden[reason] += 1;
    else shown += 1;
  }
  return { total: state.results.length, shown, hidden };
}

/** The jobs to show under the current filters, in the chosen order. */
export function visibleResults(state: AppState): ScoredJob[] {
  const list = state.results.filter((result) => !hiddenBy(result, state));
  if (state.filters.sort === 'newest') {
    return [...list].sort((a, b) => (b.job.postedAt ?? '').localeCompare(a.job.postedAt ?? ''));
  }
  return list;
}
