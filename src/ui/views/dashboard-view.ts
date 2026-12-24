/** Dashboard: where the search stands, counted from the user's own searches and applications. */
import {
  APPLICATION_DATASETS,
  JOB_DATASETS,
  type ApplicationDatasetId,
  type JobDatasetId,
} from '../../insights/datasets';
import { datasetFilters, type Filters } from '../../app/filters';
import { visibleResults, type AppState } from '../../app/store';
import type { SourceId } from '../../model/types';
import { sourceInfo } from '../../jobs/source-factory';
import {
  applicationTrend,
  byArrangement,
  byCountry,
  bySource,
  funnel,
  overview,
  RANGES,
  relevant,
  scoreDistribution,
  skillDemand,
  skillGaps,
  startedWithin,
  top,
  type Range,
} from '../../insights/statistics';
import { PERIODS, type Period } from '../../insights/report';
import { reminders } from '../../tracker/application';
import { assistantBox } from '../components/assistant-box';
import { barChart, columnChart } from '../components/charts';
import { emptyState } from '../components/empty';
import { button, checkbox, selectField } from '../components/forms';
import { openReport } from '../components/report-dialog';
import { reminderList } from '../components/reminder-list';
import { h, mount, timeAgo, type Child } from '../dom';
import { icon, type IconName } from '../icons';
import { changed, type ViewFactory } from '../view';

const card = (title: string, content: Child, note = ''): HTMLElement =>
  h('section', { class: 'chart-card' }, h('h3', {}, title), note ? h('p', { class: 'hint' }, note) : null, content);

const none = (text: string): HTMLElement => h('p', { class: 'hint' }, text);

const TILE_ICON: Readonly<Record<JobDatasetId | ApplicationDatasetId | 'saved', IconName>> = {
  discovered: 'results',
  eligible: 'check',
  strong: 'star',
  fresh: 'clock',
  saved: 'saved',
  relocation: 'move',
  sponsorship: 'document',
  check: 'question',
  ineligible: 'ban',
  sent: 'send',
  interviews: 'interview',
  offers: 'trophy',
  rejected: 'cross',
  followUps: 'clock',
};

const PRIORITY = { high: 'learn first', medium: 'worth learning', low: 'rarely asked' } as const;

export const dashboardView: ViewFactory = ({ controller, now }) => {
  let range: Range = 'all';
  let source: SourceId | '' = '';
  let onlyOpen = false;
  const body = h('div', {});

  const show = (state: AppState) => {
    /** What the choices above the numbers mean for a list: the lists behind the numbers get the same. */
    const selection: Partial<Filters> = {
      found: range,
      sources: source ? [source] : [],
      showBlocked: !onlyOpen,
    };
    const results = visibleResults({ ...state, filters: datasetFilters('discovered', selection) }, now());
    const applications = startedWithin(state.applications, range, now());
    const numbers = overview({ results, saved: state.saved, applications, fresh: state.fresh });
    const steps = funnel(applications);
    const sent = steps[0]?.count ?? 0;
    const gaps = skillGaps(results).slice(0, 8);
    const sources = [...new Set(state.results.map((r) => r.job.source))];

    const tile = (key: keyof typeof TILE_ICON, label: string, value: number, go: () => void, id: string = key) =>
      h(
        'button',
        {
          type: 'button',
          class: `tile is-${key}${value === 0 ? ' is-zero' : ''}`,
          'data-testid': `tile-${id}`,
          onclick: go,
        },
        h('span', { class: 'tile-icon', 'aria-hidden': 'true' }, icon(TILE_ICON[key])),
        h('span', { class: 'tile-value' }, value),
        h('span', { class: 'tile-label' }, label),
      );
    const jobTile = (id: JobDatasetId) =>
      tile(id, JOB_DATASETS[id].label, numbers[id], () => controller.search.openDataset(id, selection));
    const applicationTile = (id: ApplicationDatasetId, testId: string = id) =>
      tile(id, APPLICATION_DATASETS[id].label, numbers[id], () => controller.openApplications(id, range), testId);

    mount(
      body,
      h(
        'div',
        { class: 'dashboard-filters' },
        selectField('d-range', 'Period', Object.entries(RANGES), range, (value) => {
          range = value as Range;
          show(controller.store.get());
          document.getElementById('d-range')?.focus();
        }),
        selectField(
          'd-source',
          'Board',
          [['', 'All boards'], ...sources.map((id) => [id, sourceInfo(id).name] as const)],
          source,
          (value) => {
            source = value as SourceId | '';
            show(controller.store.get());
            document.getElementById('d-source')?.focus();
          },
        ),
        checkbox('d-open', 'Leave out ineligible jobs', onlyOpen, (on) => {
          onlyOpen = on;
          show(controller.store.get());
          document.getElementById('d-open')?.focus();
        }),
      ),
      h(
        'div',
        { class: 'tiles main' },
        jobTile('discovered'),
        jobTile('eligible'),
        jobTile('strong'),
        jobTile('fresh'),
        tile('saved', 'Saved', numbers.saved, () => controller.goTo('saved')),
      ),
      h('h3', { class: 'group-title' }, 'Can you take the others?'),
      h(
        'div',
        { class: 'tiles' },
        jobTile('relocation'),
        jobTile('sponsorship'),
        jobTile('check'),
        jobTile('ineligible'),
      ),
      h('h3', { class: 'group-title' }, 'Applications'),
      h(
        'div',
        { class: 'tiles' },
        applicationTile('sent'),
        applicationTile('interviews'),
        applicationTile('offers'),
        applicationTile('rejected'),
        applicationTile('followUps', 'follow-ups'),
      ),
      reminderList(reminders(state.applications, now()), controller),
      h('h3', { class: 'group-title' }, 'Your applications'),
      h(
        'div',
        { class: 'charts' },
        card(
          'How far applications got',
          sent ? barChart('Applications by step', steps, { total: sent }) : none('No applications sent yet.'),
          sent ? 'Share of all sent applications that reached each step.' : '',
        ),
        card(
          'Applications per week',
          sent
            ? columnChart('Applications per week', applicationTrend(applications, now()), {
                steps: 'Week starting on Monday',
                amount: 'Applications sent',
              })
            : none('No applications sent yet.'),
        ),
      ),
      h('h3', { class: 'group-title' }, 'Reports'),
      h(
        'p',
        { class: 'hint' },
        'New matches, applications and skills of the last days, to read, print or keep as CSV or PDF. A report is made when you open it; nothing runs in the background.',
      ),
      h(
        'div',
        { class: 'actions reports' },
        (Object.entries(PERIODS) as [Period, (typeof PERIODS)[Period]][]).map(([period, { label, days }]) => {
          const last = state.reports[period];
          const due = !!state.searchedAt && (!last || now().getTime() - Date.parse(last) >= days * 86_400_000);
          return button(
            [icon('document'), label, due ? h('span', { class: 'badge new' }, 'New') : null],
            () => openReport(controller, period, now()),
            { css: 'secondary with-icon', 'data-testid': `report-${period}` },
          );
        }),
      ),
      h('h3', { class: 'group-title' }, 'The jobs you found'),
      results.length === 0
        ? emptyState(
            state.results.length ? 'No jobs in this selection' : 'No jobs found yet',
            state.results.length
              ? 'Choose a longer period or all boards.'
              : 'Search for jobs to see how the market fits your profile.',
            state.results.length
              ? null
              : button(
                  state.profile ? 'Discover jobs' : 'Start with your CV',
                  () => controller.goTo(state.profile ? 'results' : 'cv'),
                  {
                    css: 'primary',
                  },
                ),
          )
        : h(
            'div',
            { class: 'charts' },
            card(
              'Scores',
              columnChart('Jobs by score', scoreDistribution(results), { steps: 'Score out of 100', amount: 'Jobs' }),
            ),
            card(
              'Way of working',
              barChart('Jobs by way of working', byArrangement(results), { total: results.length }),
            ),
            card(
              'Countries',
              barChart('Jobs by country', top(byCountry(results), 8)),
              'A remote job limited to several countries counts in each.',
            ),
            card(
              'Boards',
              barChart('Jobs by board', bySource(results), {
                note: (_item, i) => {
                  const own = bySource(results)[i];
                  return own ? `${own.good} good, average ${own.averageScore}` : '';
                },
              }),
              '"Good" means a score of 50 or more and not ruled out for you.',
            ),
            card(
              'Skills asked for most',
              relevant(results).length
                ? barChart('Most requested skills', skillDemand(relevant(results)).slice(0, 10), {
                    total: relevant(results).length,
                  })
                : none('No jobs in your field yet.'),
              'In jobs in your field that are not ruled out for you.',
            ),
            card(
              'What to learn next',
              gaps.length
                ? barChart('Skill gaps', gaps, { note: (_item, i) => PRIORITY[gaps[i]?.priority ?? 'low'] })
                : none('Nothing often asked for is missing.'),
              gaps.length
                ? 'Skills you do not have, by how many of these jobs name them. "Required" counts double.'
                : '',
            ),
          ),
      gaps.length
        ? assistantBox(controller, 'skill-advice', 'Explain these gaps', () =>
            [
              `Missing: ${gaps.map((g) => g.label).join(', ')}`,
              `Profile: ${state.profile?.skills.map((s) => s.name).join(', ')}`,
            ].join('\n'),
          )
        : null,
    );
  };

  const lead = h('p', { class: 'lead' });
  const showLead = (state: AppState) => {
    lead.textContent = state.searchedAt
      ? `Last search: ${timeAgo(state.searchedAt, now())}. Every number is counted from your own searches and applications.`
      : 'Every number is counted from your own searches and applications.';
  };
  showLead(controller.store.get());
  show(controller.store.get());
  return {
    element: h(
      'section',
      { class: 'step', 'aria-labelledby': 'dashboard-heading', 'data-testid': 'dashboard-step' },
      h('h2', { id: 'dashboard-heading' }, 'Dashboard'),
      lead,
      body,
    ),
    update: (state, before) => {
      if (
        changed(state, before, 'results', 'applications', 'saved', 'fresh', 'searchedAt', 'assistantReady', 'reports')
      ) {
        showLead(state);
        show(state);
      }
      return true;
    },
  };
};
