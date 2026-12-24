/** Discover Jobs: how the search is going, the filters, the ranked jobs, and below them links to other job sites. */
import { filterResults, type AppState } from '../../app/store';
import { JOB_DATASETS } from '../../insights/datasets';
import type { HiddenBy } from '../../app/filters';
import { countryByCode } from '../../knowledge/places';
import { compareBar } from '../components/compare-dialog';
import { emptyState, skeletons } from '../components/empty';
import { filterPanel } from '../components/filter-panel';
import { button } from '../components/forms';
import { JobList } from '../components/job-list';
import { webSearchPanel } from '../components/web-search-panel';
import { describeHealth } from '../../jobs/source-health';
import { dateText, h, mount, type Child } from '../dom';
import { changed, type ViewFactory } from '../view';

function profileSummary(state: AppState): string {
  const p = state.profile;
  if (!p) return '';
  const where = p.countryCode ? (countryByCode(p.countryCode)?.name ?? p.countryCode) : 'no country set';
  return `${p.titles[0] ?? p.headline ?? 'No title'} · ${p.skills.length} skills · ${p.yearsOfExperience} years · ${where}`;
}

const HIDDEN_TEXT: Readonly<Record<HiddenBy, string>> = {
  'below-score': 'below your minimum score',
  'not-open': 'ineligible',
  filter: 'left out by your filters',
  dismissed: 'dismissed or rejected',
  'excluded-word': 'with a word you excluded',
};

const time = (at: number): string => new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const sameDay = (at: number, now: Date): boolean => new Date(at).toDateString() === now.toDateString();

export const resultsView: ViewFactory = (context) => {
  const { controller, now } = context;
  const state = controller.store.get();
  const list = new JobList(context);
  const panel = filterPanel(controller, now);
  const lead = h('p', { class: 'lead profile-summary' });
  const tools = h('div', { class: 'actions search-tools' });
  const boards = h('div', {});
  const summary = h('p', { class: 'count', role: 'status', 'data-testid': 'result-count' });
  const notes = h('div', {});
  const web = h('div', {});
  const compare = compareBar(controller);
  const origin = h('div', {});

  const element = h(
    'section',
    { class: 'step', 'aria-labelledby': 'results-heading', 'data-testid': 'results-step' },
    h('h2', { id: 'results-heading' }, 'Discover jobs'),
    lead,
    tools,
    boards,
    panel.element,
    origin,
    summary,
    notes,
    h('div', { class: 'results', 'data-testid': 'results' }, list.element),
    web,
    compare.element,
  );

  const showTools = (s: AppState) => {
    mount(
      lead,
      profileSummary(s),
      ' ',
      button('Edit profile', () => controller.goTo('profile'), { css: 'link' }),
    );
    mount(
      tools,
      s.search
        ? button('Stop', () => controller.search.cancel(), { 'data-testid': 'stop-search' })
        : button(s.searchedAt || s.jobs.length ? 'Search again' : 'Find jobs', () => void controller.findJobs(), {
            css: 'primary',
            'data-testid': 'search-again',
          }),
      s.search || s.jobs.length === 0
        ? null
        : button('Refresh from the boards', () => void controller.findJobs({ fresh: true }), {
            title: 'Asks every board again, also those that answered a short while ago',
          }),
      button(s.settings.compactCards ? 'Detailed cards' : 'Compact cards', () =>
        controller.data.setSettings({ compactCards: !s.settings.compactCards }),
      ),
    );
  };

  /** Said from the second failure on: one is chance. */
  const lately = ({ health }: AppState, name: string): string | null => {
    const known = health[name];
    return known && known.failures > 1 ? ` It ${describeHealth(known, dateText)}.` : null;
  };

  const showBoards = (s: AppState) => {
    const failed = s.outcomes.filter((o) => o.error);
    const answered = s.outcomes.filter((o) => !o.error);
    const stale = answered.filter((o) => o.stale);
    const when = (o: (typeof answered)[number]): string =>
      o.cached && o.answeredAt
        ? sameDay(o.answeredAt, now())
          ? `from ${time(o.answeredAt)}`
          : `from ${new Date(o.answeredAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`
        : '';
    mount(
      boards,
      ...failed.map((o) =>
        h(
          'p',
          { class: 'notice', 'data-testid': 'source-error' },
          `${o.name} could not be reached (${o.error}).`,
          s.search ? null : lately(s, o.name),
        ),
      ),
      ...stale.map((o) =>
        h(
          'p',
          { class: 'notice', 'data-testid': 'source-stale' },
          `${o.name} did not answer (${o.stale}). Its jobs are ${when(o)}.`,
          s.search ? null : lately(s, o.name),
        ),
      ),
      failed.length + stale.length > 0 && !s.search
        ? button('Try these boards again', () => void controller.findJobs(), { 'data-testid': 'retry-boards' })
        : null,
      answered.length || s.search
        ? h(
            'ul',
            { class: 'board-counts', 'aria-label': 'Jobs found per board', 'data-testid': 'board-counts' },
            answered.map((o) =>
              h(
                'li',
                { title: o.dropped ? `${o.dropped} closed or unusable postings left out` : undefined },
                `${o.name} `,
                h('strong', {}, o.count),
                when(o) ? h('span', { class: 'when' }, ` ${when(o)}`) : null,
              ),
            ),
            s.search?.waiting.map((name) => h('li', { class: 'waiting' }, `${name} ...`)),
          )
        : null,
    );
  };

  /** Why there is nothing to see: each case needs another step. */
  const nothing = (s: AppState): Child => {
    if (s.search) return skeletons(4);
    if (s.filters.dataset) {
      return emptyState(
        `Nothing in "${JOB_DATASETS[s.filters.dataset].label}"`,
        'The dashboard counts these jobs. They change with the next search, or when you edit your profile.',
        button('Back to the dashboard', () => controller.goTo('dashboard')),
      );
    }
    if (s.filters.savedOnly) return emptyState('No saved jobs yet', 'Use "Save" on a job to keep it here.');
    if (s.results.length > 0) {
      return emptyState(
        'No jobs match your filters.',
        'Try a lower minimum score, or show the ineligible jobs too. The free boards are strongest for remote, tech, marketing, sales and support roles; for other fields, try the big job sites below.',
        button('Clear all filters', () => controller.search.clearFilters()),
      );
    }
    if (s.outcomes.length > 0 && s.outcomes.every((o) => o.error)) {
      return emptyState('No job board answered', 'Check your internet connection, then try again.');
    }
    if (s.outcomes.length > 0) {
      return emptyState(
        'The boards have no jobs for these roles',
        'Add another role to your profile, choose more boards there, or try the big job sites below.',
        button('Edit profile', () => controller.goTo('profile')),
      );
    }
    return emptyState('No search yet', 'Search the free job boards for jobs that fit your profile.');
  };

  const showList = (s: AppState) => {
    const { visible, counts } = filterResults(s, now());
    const { hidden, total, shown } = counts;
    const why = (Object.entries(HIDDEN_TEXT) as [HiddenBy, string][])
      .flatMap(([reason, text]) => (hidden[reason] > 0 ? [`${hidden[reason]} ${text}`] : []))
      .join(', ');
    const text = s.filters.savedOnly
      ? `${shown} saved job${shown === 1 ? '' : 's'}`
      : total > 0
        ? `${shown} of ${total} jobs shown${why ? `. Hidden: ${why}.` : ''}`
        : '';
    // Only when it differs: a screen reader reads every change aloud.
    if (summary.textContent !== text) summary.textContent = text;
    mount(notes, visible.length === 0 ? nothing(s) : null);
    list.show(s, visible);
  };

  /** The list was opened from the dashboard, or cleared: say so, and offer the way back. */
  const showOrigin = ({ filters, previousFilters }: AppState) => {
    const back = previousFilters
      ? button('Back to my previous filters', () => controller.search.restoreFilters(), {
          css: 'link',
          'data-testid': 'restore-filters',
        })
      : null;
    const everything = button('Show all my matches', () => controller.search.clearFilters(), { css: 'link' });
    mount(
      origin,
      filters.dataset
        ? h(
            'p',
            { class: 'origin', 'data-testid': 'dataset' },
            'From the dashboard: ',
            h('strong', {}, JOB_DATASETS[filters.dataset].label),
            '. ',
            back ?? everything,
          )
        : back
          ? h('p', { class: 'origin' }, back)
          : null,
    );
  };

  const showWeb = () => mount(web, webSearchPanel(controller));

  showTools(state);
  showBoards(state);
  showList(state);
  showOrigin(state);
  showWeb();

  return {
    element,
    update: (s, before) => {
      if (changed(s, before, 'filters')) list.resetLength();
      if (changed(s, before, 'search', 'jobs', 'settings', 'searchedAt', 'profile')) showTools(s);
      if (changed(s, before, 'filters', 'previousFilters')) showOrigin(s);
      if (changed(s, before, 'compared', 'results')) compare.update(s);
      if (changed(s, before, 'outcomes', 'search')) showBoards(s);
      if (changed(s, before, 'filters', 'presets', 'saved', 'results', 'dismissed', 'applications')) panel.update(s);
      if (
        changed(
          s,
          before,
          'results',
          'filters',
          'saved',
          'dismissed',
          'feedback',
          'compared',
          'applications',
          'settings',
          'search',
          'fresh',
          'assistantReady',
        ) ||
        (s.outcomes !== before.outcomes && s.results.length === 0)
      )
        showList(s);
      if (changed(s, before, 'profile')) showWeb();
      return true;
    },
  };
};
