/** Feedback on recommended jobs, and what the app may learn from it. */
import type { Job } from '../../model/types';
import { FEEDBACK, factsOf, type FeedbackKind } from '../../recommend/feedback';
import { learn, type Signal } from '../../recommend/preferences';
import { companyName } from '../../jobs/company-catalog';
import type { AppState } from '../store';
import { keep, type ActionContext } from './context';

/** Every signal, also those the user switched off. */
export function allSignals(state: AppState): Signal[] {
  const { feedback, saved, applications, dismissed, companies, profile, results } = state;
  const gone = new Set(dismissed);
  return learn({
    feedback,
    saved,
    applications,
    dismissed: results.filter((r) => gone.has(r.job.id)).map((r) => r.job),
    followedCompanies: companies.map(companyName),
    ...(profile ? { profile } : {}),
  });
}

export const activeSignals = (state: AppState): Signal[] =>
  state.settings.learnPreferences ? allSignals(state).filter((s) => !state.mutedSignals.includes(s.id)) : [];

export class RecommendationActions {
  constructor(
    private readonly context: ActionContext,
    private readonly rescore: () => void,
    private readonly dismiss: (jobId: string, on: boolean) => void,
    private readonly markApplied: (job: Job) => void,
  ) {}

  /** Unsuitable jobs leave the list at once; the order of the others changes with the next search. */
  give(job: Job, kind: FeedbackKind): void {
    const { feedback, dismissed, settings, applications } = this.context.store.get();
    const wasDismissed = dismissed.includes(job.id);
    keep(this.context, 'feedback', {
      ...feedback,
      [job.id]: { kind, at: this.context.now().toISOString(), facts: factsOf(job) },
    });
    if (kind === 'already-applied') this.markApplied(job);
    else if (kind !== 'relevant') this.dismiss(job.id, true);
    const effect = settings.learnPreferences
      ? 'It counts from the next search.'
      : 'To rank by your feedback, switch on "Learn from my choices" in Settings.';
    this.context.say(`Noted: ${FEEDBACK[kind].toLowerCase()}. ${effect}`, () => {
      keep(this.context, 'feedback', feedback);
      if (kind === 'already-applied') keep(this.context, 'applications', applications);
      else if (kind !== 'relevant' && !wasDismissed) this.dismiss(job.id, false);
      this.context.say('Your feedback was taken back.');
    });
  }

  withdraw(jobId: string): void {
    const { [jobId]: _gone, ...rest } = this.context.store.get().feedback;
    keep(this.context, 'feedback', rest);
    this.rescore();
  }

  setMuted(signalId: string, muted: boolean): void {
    const rest = this.context.store.get().mutedSignals.filter((id) => id !== signalId);
    keep(this.context, 'mutedSignals', muted ? [...rest, signalId] : rest);
    this.rescore();
  }

  /** Forgets the feedback. Saved jobs and applications stay: they are the user's own records. */
  reset(): void {
    keep(this.context, 'feedback', {});
    keep(this.context, 'mutedSignals', []);
    this.rescore();
    this.context.say('Your feedback is forgotten. Saved jobs and applications are kept.');
  }
}
