/** Dashboard: where the search stands, counted from the user's own searches and applications. */
import type { AppState } from '../../app/store';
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
  seenWithin,
  skillDemand,
  skillGaps,
  startedWithin,
  top,
  type Range,
} from '../../insights/statistics';
import { reminders } from '../../tracker/application';
import { assistantBox } from '../components/assistant-box';
import { barChart, columnChart } from '../components/charts';
import { emptyState } from '../components/empty';
import { button, checkbox, selectField } from '../components/forms';
import { reminderList } from '../components/reminder-list';
import { h, mount, timeAgo, type Child } from '../dom';
import { changed, type ViewFactory } from '../view';

const card = (title: string, content: Child, note = ''): HTMLElement =>
  h('section', { class: 'chart-card' }, h('h3', {}, title), note ? h('p', { class: 'hint' }, note) : null, content);

const none = (text: string): HTMLElement => h('p', { class: 'hint' }, text);

const PRIORITY = { high: 'learn first', medium: 'worth learning', low: 'rarely asked' } as const;

export const dashboardView: ViewFactory = ({ controller, now }) => {
  let range: Range = 'all';
  let source: SourceId | '' = '';
  let onlyOpen = false;
  const body = h('div', {});

  const show = (state: AppState) => {
    const inRange = seenWithin(state.results, state.seen, range, now());
    const results = inRange.filter(
      (r) => (!source || r.job.source === source) && (!onlyOpen || !r.blocked) && !r.excluded,
    );
    const applications = startedWithin(state.applications, range, now());
    const numbers = overview({ results, saved: state.saved, applications, fresh: state.fresh });
    const steps = funnel(applications);
    const sent = steps[0]?.count ?? 0;
    const gaps = skillGaps(results).slice(0, 8);
    const sources = [...new Set(state.results.map((r) => r.job.source))];

    const tile = (label: string, value: number, go: () => void, id: string) =>
      h(
        'button',
        { type: 'button', class: 'tile', 'data-testid': `tile-${id}`, onclick: go },
        h('span', { class: 'tile-value' }, value),
        h('span', { class: 'tile-label' }, label),
      );
    const jobs = () => controller.goTo('results');
    const tracker = () => controller.goTo('tracker');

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
        checkbox('d-open', 'Only jobs open to me', onlyOpen, (on) => {
          onlyOpen = on;
          show(controller.store.get());
          document.getElementById('d-open')?.focus();
        }),
      ),
      h(
        'div',
        { class: 'tiles' },
        tile('Jobs found', numbers.discovered, jobs, 'discovered'),
        tile('Open to you', numbers.eligible, jobs, 'eligible'),
        tile('Strong matches', numbers.strong, jobs, 'strong'),
        tile('New since the search before', numbers.fresh, jobs, 'fresh'),
        tile('Saved', numbers.saved, () => controller.goTo('saved'), 'saved'),
        tile('Applications sent', numbers.sent, tracker, 'sent'),
        tile('Interviews scheduled', numbers.interviews, tracker, 'interviews'),
        tile('Offers', numbers.offers, tracker, 'offers'),
        tile('Rejected', numbers.rejected, tracker, 'rejected'),
        tile('Follow-ups planned', numbers.followUps, tracker, 'follow-ups'),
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
            ? columnChart('Applications per week', applicationTrend(applications, now()))
            : none('No applications sent yet.'),
          sent ? 'Weeks by their Monday.' : '',
        ),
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
            card('Scores', columnChart('Jobs by score', scoreDistribution(results)), 'Number of jobs per score group.'),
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
              '"Good" means a score of 50 or more and open to you.',
            ),
            card(
              'Skills asked for most',
              relevant(results).length
                ? barChart('Most requested skills', skillDemand(relevant(results)).slice(0, 10), {
                    total: relevant(results).length,
                  })
                : none('No jobs in your field yet.'),
              'In jobs that are open to you and in your field.',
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
      if (changed(state, before, 'results', 'applications', 'saved', 'fresh', 'searchedAt', 'assistantReady')) {
        showLead(state);
        show(state);
      }
      return true;
    },
  };
};
