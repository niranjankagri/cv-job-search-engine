/** The chosen jobs side by side, and the bar that says which are chosen. */
import type { Controller } from '../../app/controller';
import type { AppState } from '../../app/store';
import { compareJobs, MAX_COMPARED } from '../../insights/comparison';
import { safeUrl } from '../../jobs/valid-job';
import type { ScoredJob } from '../../model/types';
import { dateText, h, mount, type Child } from '../dom';
import { openDialog } from './dialog';
import { button } from './forms';
import { statusSelect } from './job-card';

const chosen = (state: AppState): ScoredJob[] =>
  state.compared.flatMap((id) => state.results.find((r) => r.job.id === id) ?? []);

function table(controller: Controller, results: readonly ScoredJob[], onlyDifferent: boolean, close: () => void) {
  const { saved, dismissed, applications } = controller.store.get();
  const named = (text: string, { job }: ScoredJob) => ({ 'aria-label': `${text} ${job.title} at ${job.company}` });
  const leave = (action: () => void) => () => {
    close();
    action();
  };
  const actions = (result: ScoredJob): Child[] => {
    const { job } = result;
    const isSaved = job.id in saved;
    const isDismissed = dismissed.includes(job.id);
    return [
      button(isSaved ? 'Saved ✓' : 'Save', () => controller.toggleSaved(job), {
        'aria-pressed': isSaved ? 'true' : 'false',
        ...named(isSaved ? 'Remove from saved:' : 'Save', result),
      }),
      button(
        'Create resume',
        leave(() => controller.createResumeForJob(job)),
        named('Create resume for', result),
      ),
      button(
        'Cover letter',
        leave(() => controller.letters.createForJob(job)),
        named('Write cover letter for', result),
      ),
      statusSelect(`compare-status-${job.id}`, `${job.title} at ${job.company}`, applications[job.id], (status) =>
        controller.tracker.setStatus(job, status),
      ),
      button(
        isDismissed ? 'Bring back' : 'Not interested',
        () => controller.search.setDismissed(job.id, !isDismissed),
        { css: 'link', ...named(isDismissed ? 'Bring back' : 'Not interested in', result) },
      ),
      button('Take out', () => controller.search.setCompared(job.id, false), {
        css: 'link',
        ...named('Take out of the comparison:', result),
      }),
    ];
  };
  const rows = compareJobs(results).filter((row) => !onlyDifferent || row.differs);
  return h(
    'div',
    { class: 'table-wrap compare-wrap', tabindex: 0, role: 'region', 'aria-label': 'Comparison' },
    h(
      'table',
      { class: 'job-compare', 'data-testid': 'job-comparison' },
      h(
        'thead',
        {},
        h(
          'tr',
          {},
          h('td', {}),
          results.map(({ job }) => {
            const url = safeUrl(job.url);
            return h(
              'th',
              { scope: 'col' },
              url ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, job.title) : job.title,
              h('span', { class: 'hint' }, job.company),
            );
          }),
        ),
      ),
      h(
        'tbody',
        {},
        rows.map((row) =>
          h(
            'tr',
            { class: row.differs ? 'differs' : '' },
            h(
              'th',
              { scope: 'row' },
              row.label,
              row.differs ? h('span', { class: 'visually-hidden' }, ' (differs)') : null,
            ),
            row.values.map((value, i) =>
              h(
                'td',
                { class: row.best === i ? 'best' : '', 'data-job': results[i]?.job.company },
                row.label === 'Posted' && /^\d/.test(value) ? dateText(value) : value,
                row.best === i ? h('span', { class: 'badge available' }, 'best') : null,
              ),
            ),
          ),
        ),
        h(
          'tr',
          {},
          h('th', { scope: 'row' }, 'What next?'),
          results.map((result) =>
            h('td', { 'data-job': result.job.company }, h('div', { class: 'compare-actions' }, actions(result))),
          ),
        ),
      ),
    ),
  );
}

export function openComparison(controller: Controller): void {
  let onlyDifferent = false;
  const body = h('div', {});
  let stop = () => undefined as void;
  const dialog = openDialog(
    'Compare jobs',
    (close) => {
      const show = () => {
        const results = chosen(controller.store.get());
        if (results.length === 0) {
          close();
          return;
        }
        const focused = document.activeElement?.getAttribute('aria-label');
        mount(body, table(controller, results, onlyDifferent, close));
        // The pressed button was made again.
        if (focused && !body.contains(document.activeElement))
          [...body.querySelectorAll<HTMLElement>('[aria-label]')]
            .find((e) => e.getAttribute('aria-label') === focused)
            ?.focus();
      };
      show();
      stop = controller.store.subscribe((state, before) => {
        if (
          state.compared !== before.compared ||
          state.saved !== before.saved ||
          state.dismissed !== before.dismissed ||
          state.applications !== before.applications ||
          state.results !== before.results
        )
          show();
      });
      return [
        h(
          'div',
          { class: 'compare-tools' },
          h(
            'label',
            { class: 'check' },
            h('input', {
              type: 'checkbox',
              id: 'only-different',
              onchange: (e: Event) => {
                onlyDifferent = (e.target as HTMLInputElement).checked;
                show();
              },
            }),
            ' Only where they differ',
          ),
          button('Close', close),
        ),
        body,
      ];
    },
    'compare-dialog',
  );
  dialog.addEventListener('close', () => stop());
}

/** Stays at the bottom of the page while jobs are chosen. */
export function compareBar(controller: Controller): { element: HTMLElement; update(state: AppState): void } {
  const element = h('div', { class: 'compare-bar', role: 'region', 'aria-label': 'Jobs to compare' });
  const update = (state: AppState) => {
    const results = chosen(state);
    element.hidden = results.length === 0;
    mount(
      element,
      h(
        'span',
        { 'data-testid': 'compare-count' },
        `${results.length} of ${MAX_COMPARED} to compare: ${results.map((r) => r.job.company).join(', ')}`,
      ),
      results.length > 1
        ? button('Compare', () => openComparison(controller), { css: 'primary', 'data-testid': 'open-comparison' })
        : h('span', { class: 'hint' }, 'Choose at least one more.'),
      button('Clear', () => controller.search.clearCompared(), { css: 'link', 'aria-label': 'Clear the comparison' }),
    );
  };
  update(controller.store.get());
  return { element, update };
}
