/** Saved Jobs: kept in the browser with their whole text, so they stay readable after the posting is gone. */
import type { AppState } from '../../app/store';
import type { Job } from '../../model/types';
import { compareBar } from '../components/compare-dialog';
import { emptyState } from '../components/empty';
import { button, textField } from '../components/forms';
import { statusSelect } from '../components/job-card';
import { JobList } from '../components/job-list';
import { safeUrl } from '../../jobs/valid-job';
import { h, mount } from '../dom';
import { changed, type ViewFactory } from '../view';

export const savedView: ViewFactory = (context) => {
  const { controller } = context;
  const list = new JobList(context);
  const count = h('p', { class: 'count', role: 'status', 'data-testid': 'saved-total' });
  const notes = h('div', {});
  const compare = compareBar(controller);
  let filter = '';

  const fits = (job: Job) =>
    `${job.title} ${job.company} ${job.location}`.toLowerCase().includes(filter.trim().toLowerCase());

  /** Without a profile there is no score: the jobs are listed plainly. */
  const plain = (state: AppState, job: Job): HTMLElement =>
    h(
      'article',
      { class: 'job plain', 'data-testid': 'job' },
      h(
        'div',
        { class: 'body' },
        h(
          'h3',
          {},
          safeUrl(job.url)
            ? h('a', { href: job.url, target: '_blank', rel: 'noopener noreferrer' }, job.title)
            : job.title,
        ),
        h('p', { class: 'facts' }, [job.company, job.location].filter(Boolean).join(' · ')),
        h('details', {}, h('summary', {}, 'Job description'), h('div', { class: 'description' }, job.description)),
        h(
          'div',
          { class: 'job-actions' },
          button('Remove', () => controller.toggleSaved(job)),
          statusSelect(`status-${job.id}`, job.title, state.applications[job.id], (status) =>
            controller.tracker.setStatus(job, status),
          ),
        ),
      ),
    );

  const show = (state: AppState) => {
    const jobs = Object.values(state.saved).filter(fits);
    const results = state.results.filter((r) => r.job.id in state.saved && fits(r.job));
    const total = Object.keys(state.saved).length;
    count.textContent = total ? `${jobs.length} of ${total} saved job${total === 1 ? '' : 's'}` : '';
    const scored = new Set(results.map((r) => r.job.id));
    mount(
      notes,
      total === 0
        ? emptyState(
            'No saved jobs yet',
            'Press "Save" on a job to keep it here, with its description, also after the posting is closed.',
            button('Discover jobs', () => controller.goTo(state.profile ? 'results' : 'cv'), { css: 'primary' }),
          )
        : null,
      ...jobs.filter((job) => !scored.has(job.id)).map((job) => plain(state, job)),
    );
    list.show(state, results);
  };

  const element = h(
    'section',
    { class: 'step', 'aria-labelledby': 'saved-heading', 'data-testid': 'saved-step' },
    h('h2', { id: 'saved-heading' }, 'Saved jobs'),
    h('p', { class: 'lead' }, 'They stay in this browser until you remove them.'),
    textField(
      'saved-filter',
      'Find in saved jobs',
      '',
      (text) => {
        filter = text;
        show(controller.store.get());
      },
      { type: 'search', live: true },
    ),
    count,
    notes,
    list.element,
    compare.element,
  );
  show(controller.store.get());
  return {
    element,
    update: (state, before) => {
      if (changed(state, before, 'saved', 'results', 'applications', 'settings', 'dismissed', 'compared', 'feedback'))
        show(state);
      if (changed(state, before, 'compared', 'results')) compare.update(state);
      return true;
    },
  };
};
