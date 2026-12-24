/**
 * A growing list of job cards. A card is only built again when something it shows has changed, so opened
 * descriptions, the keyboard focus and the scroll position stay where they are while results come in.
 */
import type { AppState } from '../../app/store';
import type { ScoredJob } from '../../model/types';
import type { Application } from '../../tracker/application';
import { h } from '../dom';
import type { ViewContext } from '../view';
import { assistantBox } from './assistant-box';
import { button } from './forms';
import { jobCard } from './job-card';

/** Jobs added to the page at a time. */
const PAGE = 25;

interface Shown {
  readonly element: HTMLElement;
  readonly result: ScoredJob;
  readonly key: string;
  readonly applications: Readonly<Record<string, Application>>;
}

/** Same job, same score, same explanation: the card would look the same. */
const sameResult = (a: ScoredJob, b: ScoredJob): boolean =>
  a === b ||
  (a.job === b.job &&
    a.score === b.score &&
    a.blocked === b.blocked &&
    a.preference?.reasons.join() === b.preference?.reasons.join() &&
    a.preference?.points === b.preference?.points &&
    a.reasons.length === b.reasons.length &&
    a.reasons.every((reason, i) => reason.text === b.reasons[i]?.text) &&
    a.matchedSkills.join() === b.matchedSkills.join() &&
    a.missingMandatory.join() === b.missingMandatory.join());

export class JobList {
  readonly element = h('div', { class: 'job-list' });
  private readonly more = h('div', { class: 'show-more' });
  private readonly cards = new Map<string, Shown>();
  private limit = PAGE;

  constructor(private readonly context: ViewContext) {}

  resetLength(): void {
    this.limit = PAGE;
  }

  show(state: AppState, results: readonly ScoredJob[]): void {
    const page = results.slice(0, this.limit);
    const elements: HTMLElement[] = page.map((result) => this.card(state, result));
    const ids = new Set(page.map((r) => r.job.id));
    for (const id of this.cards.keys()) if (!ids.has(id)) this.cards.delete(id);
    const left = results.length - page.length;
    this.more.replaceChildren(
      ...(left > 0
        ? [
            button(`Show more (${left} left)`, () => {
              const first = this.limit;
              this.limit += PAGE;
              this.show(this.context.controller.store.get(), results);
              // The button is gone or moved down: continue at the first new job.
              this.element.querySelectorAll<HTMLElement>('.job h3 a')[first]?.focus();
            }),
          ]
        : []),
    );
    this.place([...elements, this.more]);
  }

  /** Puts the elements in order and touches only those that are not in place: moving a node would drop its focus. */
  private place(elements: readonly HTMLElement[]): void {
    const wanted = new Set<Element>(elements);
    for (const child of [...this.element.children]) if (!wanted.has(child)) child.remove();
    elements.forEach((element, i) => {
      if (this.element.children[i] !== element) this.element.insertBefore(element, this.element.children[i] ?? null);
    });
  }

  private card(state: AppState, result: ScoredJob): HTMLElement {
    const { job } = result;
    const { controller, now } = this.context;
    const saved = job.id in state.saved;
    const dismissed = state.dismissed.includes(job.id);
    const compared = state.compared.includes(job.id);
    const isNew = state.fresh.has(job.id);
    const { compactCards: compact, showLogos: showLogo } = state.settings;
    const feedback = state.feedback[job.id]?.kind;
    const key = [feedback, state.assistantReady, saved, dismissed, compared, isNew, compact, showLogo].join();
    const before = this.cards.get(job.id);
    if (
      before &&
      before.key === key &&
      before.applications === state.applications &&
      sameResult(before.result, result)
    ) {
      return before.element;
    }
    const open = new Set(
      [...(before?.element.querySelectorAll<HTMLElement>('details[open]') ?? [])].map((d) => d.dataset.part ?? ''),
    );
    const element = jobCard({
      result,
      saved,
      dismissed,
      compared,
      isNew,
      feedback,
      applications: state.applications,
      compact,
      showLogo,
      now: now(),
      open,
      help: (part) =>
        part === 'text'
          ? assistantBox(controller, 'analyse-job', 'Summarise this posting', () => `${job.title}\n${job.description}`)
          : assistantBox(controller, 'compare-role', 'Compare the work with my profile', () => {
              const { profile } = controller.store.get();
              const own = [profile?.titles.join(', '), profile?.skills.map((s) => s.name).join(', ')].join('\n');
              return `Profile:\n${own}\n\nPosting:\n${job.title}\n${job.description}`;
            }),
      actions: {
        onSave: () => controller.toggleSaved(job),
        onResume: () => controller.createResumeForJob(job),
        onLetter: () => controller.letters.createForJob(job),
        onDismiss: () => controller.search.setDismissed(job.id, !dismissed),
        onCompare: () => controller.search.setCompared(job.id, !compared),
        onFeedback: (kind) => controller.recommendations.give(job, kind),
        onStatus: (status) => controller.tracker.setStatus(job, status),
      },
    });
    // The pressed button is replaced with the card: keep the focus on its successor.
    const active = document.activeElement;
    const index = before?.element.contains(active)
      ? [...before.element.querySelectorAll('button, a, select, summary')].indexOf(active as Element)
      : -1;
    if (before && index >= 0) {
      before.element.replaceWith(element);
      element.querySelectorAll<HTMLElement>('button, a, select, summary')[index]?.focus({ preventScroll: true });
    }
    this.cards.set(job.id, { element, result, key, applications: state.applications });
    return element;
  }
}
