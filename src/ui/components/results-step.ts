/**
 * Step 3: ranked jobs with filters. The toolbar is built once; only the list below it is rebuilt when results,
 * filters or saved jobs change, so typing in the filter box keeps its focus.
 */
import type { Controller } from '../../app/controller';
import { visibleResults, type AppState } from '../../app/store';
import { countryByCode } from '../../knowledge/places';
import { h, mount } from '../dom';
import { jobCard } from './job-card';
import { webSearchPanel } from './web-search-panel';

/** Jobs added to the page at a time. */
const PAGE = 25;

function profileSummary(state: AppState): string {
  const p = state.profile;
  if (!p) return '';
  const where = p.countryCode ? (countryByCode(p.countryCode)?.name ?? p.countryCode) : 'no country set';
  return `${p.titles[0] ?? p.headline ?? 'No title'} · ${p.skills.length} skills · ${p.yearsOfExperience} years · ${where}`;
}

export function renderList(container: HTMLElement, controller: Controller, now: Date, limit = PAGE): void {
  const state = controller.store.get();
  const visible = visibleResults(state);
  const hidden = state.results.filter((r) => !r.excluded).length - visible.length;
  const blocked = state.results.filter((r) => r.blocked).length;

  const summary = h(
    'p',
    { class: 'count', role: 'status', 'data-testid': 'result-count' },
    state.filters.savedOnly
      ? `${visible.length} saved job${visible.length === 1 ? '' : 's'}`
      : `${visible.length} of ${state.results.length} jobs shown`,
    hidden > 0 && !state.filters.savedOnly ? ` (${hidden} below your filters` : '',
    hidden > 0 && !state.filters.savedOnly && blocked > 0 && !state.filters.showBlocked
      ? `, ${blocked} not open to you)`
      : hidden > 0 && !state.filters.savedOnly
        ? ')'
        : '',
  );

  const empty =
    visible.length === 0
      ? h(
          'div',
          { class: 'empty', 'data-testid': 'empty' },
          state.filters.savedOnly
            ? h('p', {}, 'No saved jobs yet. Use "Save" on a job to keep it here.')
            : [
                h('p', {}, 'No jobs match your filters.'),
                h(
                  'p',
                  {},
                  'Try a lower minimum score, or show the jobs that are not open to you. The free boards are strongest ',
                  'for remote, tech, marketing, sales and support roles; for other fields, try the big job sites above.',
                ),
              ],
        )
      : null;

  const savedCount = document.getElementById('saved-count');
  if (savedCount) savedCount.textContent = `Saved (${Object.keys(state.saved).length})`;
  mount(
    container,
    summary,
    ...(empty ? [empty] : []),
    ...visible.slice(0, limit).map((r) =>
      jobCard(r, r.job.id in state.saved, now, {
        onSave: () => controller.toggleSaved(r.job),
        onResume: () => controller.createResumeForJob(r.job),
      }),
    ),
    ...(visible.length > limit
      ? [
          h(
            'button',
            {
              type: 'button',
              class: 'secondary show-more',
              onclick: () => {
                renderList(container, controller, now, limit + PAGE);
                // The button is gone or moved down: continue at the first new job.
                container.querySelectorAll<HTMLElement>('.job h3 a')[limit]?.focus();
              },
            },
            `Show more (${visible.length - limit} left)`,
          ),
        ]
      : []),
  );
}

export function resultsStep(controller: Controller, now: Date): { element: HTMLElement; list: HTMLElement } {
  const state = controller.store.get();
  const f = state.filters;
  const list = h('div', { class: 'results', 'data-testid': 'results', 'aria-live': 'polite' });

  const notices = state.outcomes
    .filter((o) => o.error)
    .map((o) =>
      h('p', { class: 'notice', 'data-testid': 'source-error' }, `${o.name} could not be reached (${o.error}).`),
    );

  const element = h(
    'section',
    { class: 'step', 'aria-labelledby': 'results-heading', 'data-testid': 'results-step' },
    h('h2', { id: 'results-heading' }, '3. Jobs for you'),
    h(
      'p',
      { class: 'lead profile-summary' },
      profileSummary(state),
      ' ',
      h('button', { type: 'button', class: 'link', onclick: () => controller.goTo('profile') }, 'Edit profile'),
      ' ',
      h('button', { type: 'button', class: 'link', onclick: () => void controller.findJobs() }, 'Search again'),
    ),
    ...notices,
    h(
      'ul',
      { class: 'board-counts', 'aria-label': 'Jobs found per board', 'data-testid': 'board-counts' },
      state.outcomes.filter((o) => !o.error).map((o) => h('li', {}, `${o.name} `, h('strong', {}, o.count))),
    ),
    webSearchPanel(controller),
    h(
      'div',
      { class: 'toolbar', role: 'group', 'aria-label': 'Filters' },
      h(
        'label',
        { for: 'min-score' },
        'Minimum score ',
        h('output', { id: 'min-score-value', for: 'min-score' }, f.minScore),
      ),
      h('input', {
        id: 'min-score',
        type: 'range',
        min: 0,
        max: 90,
        step: 5,
        value: String(f.minScore),
        oninput: (e: Event) => {
          const value = Number((e.target as HTMLInputElement).value);
          const output = document.getElementById('min-score-value');
          if (output) output.textContent = String(value);
          controller.setFilters({ minScore: value });
        },
      }),
      h('input', {
        id: 'filter-text',
        type: 'search',
        placeholder: 'Filter by title, company, place',
        'aria-label': 'Filter by title, company or place',
        value: f.text,
        oninput: (e: Event) => controller.setFilters({ text: (e.target as HTMLInputElement).value }),
      }),
      h(
        'label',
        { class: 'check', for: 'remote-only' },
        h('input', {
          id: 'remote-only',
          type: 'checkbox',
          checked: f.remoteOnly,
          onchange: (e: Event) => controller.setFilters({ remoteOnly: (e.target as HTMLInputElement).checked }),
        }),
        'Remote only',
      ),
      h(
        'label',
        { class: 'check', for: 'show-blocked' },
        h('input', {
          id: 'show-blocked',
          type: 'checkbox',
          checked: f.showBlocked,
          onchange: (e: Event) => controller.setFilters({ showBlocked: (e.target as HTMLInputElement).checked }),
        }),
        'Also jobs not open to me',
      ),
      h(
        'label',
        { class: 'check', for: 'saved-only' },
        h('input', {
          id: 'saved-only',
          type: 'checkbox',
          checked: f.savedOnly,
          onchange: (e: Event) => controller.setFilters({ savedOnly: (e.target as HTMLInputElement).checked }),
        }),
        h('span', { id: 'saved-count' }, `Saved (${Object.keys(state.saved).length})`),
      ),
      h(
        'label',
        { for: 'sort' },
        'Sort ',
        h(
          'select',
          {
            id: 'sort',
            onchange: (e: Event) =>
              controller.setFilters({ sort: (e.target as HTMLSelectElement).value as 'score' | 'newest' }),
          },
          h('option', { value: 'score', selected: f.sort === 'score' }, 'Best match'),
          h('option', { value: 'newest', selected: f.sort === 'newest' }, 'Newest'),
        ),
      ),
    ),
    list,
  );
  renderList(list, controller, now);
  return { element, list };
}
