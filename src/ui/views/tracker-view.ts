/** Application Tracker: every application as a table or a board, with reminders, own entries and export. */
import { APPLICATION_DATASETS, type ApplicationDatasetId } from '../../insights/datasets';
import type { AppState } from '../../app/store';
import { isExpired } from '../../jobs/valid-job';
import { RANGES, startedWithin, type Range } from '../../insights/statistics';
import {
  APPLICATION_STATUSES,
  isClosed,
  reminders,
  STATUS_LABEL,
  wasSent,
  type Application,
  type ApplicationStatus,
} from '../../tracker/application';
import { applicationsToCsv, applicationsToXlsx, XLSX_MIME } from '../../tracker/export';
import { openApplication } from '../components/application-dialog';
import { openDialog } from '../components/dialog';
import { emptyState } from '../components/empty';
import { areaField, button, select, selectField, textField } from '../components/forms';
import { statusSelect } from '../components/job-card';
import { reminderList } from '../components/reminder-list';
import { dateText, h, mount } from '../dom';
import { downloadFile } from '../download';
import { changed, type ViewFactory } from '../view';

/** Columns that are always on the board; the others appear when something is in them. */
const MAIN_COLUMNS: readonly ApplicationStatus[] = [
  'saved',
  'preparing',
  'applied',
  'interview-scheduled',
  'offer',
  'rejected',
];

export const trackerView: ViewFactory = ({ controller, now }) => {
  let mode: 'table' | 'board' = 'table';
  let text = '';
  const opened = controller.store.get().applicationSet;
  let status: ApplicationStatus | ApplicationDatasetId | 'open' | '' = opened?.id ?? '';
  /** Set when the page was opened from a dashboard number for a period. */
  let range: Range = opened?.range ?? 'all';
  const body = h('div', { 'data-testid': 'applications' });
  const coming = h('div', {});
  const shown = h('div', {});
  const modes = h('div', { class: 'segmented', role: 'group', 'aria-label': 'View' });

  const matching = (state: AppState): Application[] =>
    Object.values(startedWithin(state.applications, range, now()))
      .filter((a) => {
        if (status === '') return true;
        if (status === 'open') return !isClosed(a.status);
        // "Rejected" is a dashboard number and a status, and both mean the same.
        const dataset = status in APPLICATION_DATASETS && APPLICATION_DATASETS[status as ApplicationDatasetId];
        return dataset ? dataset.keep(a) : a.status === status;
      })
      .filter((a) =>
        [a.job.title, a.job.company, a.job.location, a.notes, a.recruiter]
          .join(' ')
          .toLowerCase()
          .includes(text.trim().toLowerCase()),
      )
      .sort((a, b) => (b.history.at(-1)?.at ?? '').localeCompare(a.history.at(-1)?.at ?? ''));

  const open = (a: Application, css = 'link') =>
    button(a.job.title, () => openApplication(controller, a.id), { css, 'aria-label': `Open ${a.job.title}` });
  const move = (a: Application) =>
    statusSelect(`t-status-${a.id}`, a.job.title, a, (next) => {
      controller.tracker.setStatus(a.job, next);
      document.getElementById(`t-status-${a.id}`)?.focus();
    });

  const table = (list: Application[]) =>
    h(
      'div',
      { class: 'table-wrap', tabindex: 0, role: 'region', 'aria-label': 'Applications' },
      h(
        'table',
        { class: 'data-table' },
        h(
          'thead',
          {},
          h(
            'tr',
            {},
            ['Job', 'Company', 'Status', 'Applied', 'Next', 'Notes'].map((name) => h('th', { scope: 'col' }, name)),
          ),
        ),
        h(
          'tbody',
          {},
          list.map((a) => {
            const today = now().toISOString().slice(0, 10);
            const interview = a.interviews?.find((at) => at.slice(0, 10) >= today);
            const next = interview
              ? `Interview ${dateText(interview)}`
              : a.followUpOn && !isClosed(a.status)
                ? `Follow up ${dateText(a.followUpOn)}`
                : !wasSent(a) && !isClosed(a.status) && isExpired(a.job, now())
                  ? 'Closed for applications'
                  : '';
            return h(
              'tr',
              { 'data-testid': 'application' },
              h('th', { scope: 'row' }, open(a)),
              h('td', {}, a.job.company),
              h('td', {}, move(a)),
              h('td', {}, a.appliedOn ? dateText(a.appliedOn) : ''),
              h('td', {}, next),
              h('td', { class: 'notes-cell' }, a.notes ?? ''),
            );
          }),
        ),
      ),
    );

  const board = (list: Application[]) =>
    h(
      'div',
      { class: 'board', 'data-testid': 'board', tabindex: 0, role: 'region', 'aria-label': 'Applications by status' },
      APPLICATION_STATUSES.filter((s) => MAIN_COLUMNS.includes(s) || list.some((a) => a.status === s)).map((column) => {
        const own = list.filter((a) => a.status === column);
        const element = h(
          'section',
          { class: 'board-column', 'aria-label': `${STATUS_LABEL[column]}, ${own.length}`, 'data-status': column },
          h('h3', {}, STATUS_LABEL[column], ' ', h('span', { class: 'hint' }, own.length)),
          own.map((a) => {
            const item = h(
              'article',
              { class: 'board-card', draggable: 'true', 'data-testid': 'application' },
              open(a),
              h('p', { class: 'facts' }, a.job.company),
              move(a),
            );
            item.addEventListener('dragstart', (event) => event.dataTransfer?.setData('text/plain', a.id));
            return item;
          }),
        );
        // Dragging is a shortcut; the status list on each card does the same with the keyboard.
        element.addEventListener('dragover', (event) => {
          event.preventDefault();
          element.classList.add('dragging');
        });
        element.addEventListener('dragleave', () => element.classList.remove('dragging'));
        element.addEventListener('drop', (event) => {
          event.preventDefault();
          element.classList.remove('dragging');
          const dropped = controller.store.get().applications[event.dataTransfer?.getData('text/plain') ?? ''];
          if (dropped) controller.tracker.setStatus(dropped.job, column);
        });
        return element;
      }),
    );

  const show = (state: AppState) => {
    const total = Object.keys(state.applications).length;
    const list = matching(state);
    const narrowed = status !== '' || range !== 'all' || text.trim() !== '';
    mount(
      shown,
      total > 0
        ? h(
            'p',
            { class: 'count', role: 'status', 'data-testid': 'application-count' },
            `${list.length} of ${total} application${total === 1 ? '' : 's'}${range === 'all' ? '' : `, ${RANGES[range].toLowerCase()}`}. `,
            narrowed ? button('Show all', showAll, { css: 'link' }) : null,
          )
        : null,
    );
    mount(coming, reminderList(reminders(state.applications, now()), controller));
    mount(
      modes,
      ...(['table', 'board'] as const).map((value) =>
        button(
          value === 'table' ? 'Table' : 'Board',
          () => {
            mode = value;
            show(controller.store.get());
            modes.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
          },
          { css: '', 'aria-pressed': mode === value ? 'true' : 'false' },
        ),
      ),
    );
    mount(
      body,
      total === 0
        ? emptyState(
            'No applications yet',
            'Choose "Track application" on a job, or add one you found elsewhere.',
            button('Add an application', addEntry, { css: 'primary' }),
          )
        : list.length === 0
          ? emptyState('Nothing found', 'No application fits this search.')
          : mode === 'table'
            ? table(list)
            : board(list),
    );
  };

  const showAll = () => {
    status = '';
    range = 'all';
    text = '';
    statusField.value = '';
    search.value = '';
    show(controller.store.get());
    search.focus();
  };

  const addEntry = () => {
    const entry = { title: '', company: '', url: '', location: '', description: '' };
    let chosen: ApplicationStatus = 'applied';
    openDialog('Add an application', (close) => {
      const problem = h('p', { class: 'notice', role: 'alert', hidden: true }, 'A title and a company are needed.');
      return [
        textField('m-title', 'Job title', '', (v) => (entry.title = v), { live: true }),
        textField('m-company', 'Company', '', (v) => (entry.company = v), { live: true }),
        textField('m-url', 'Link to the posting', '', (v) => (entry.url = v), { live: true, type: 'url' }),
        textField('m-location', 'Location', '', (v) => (entry.location = v), { live: true }),
        selectField(
          'm-status',
          'Status',
          APPLICATION_STATUSES.slice(1).map((s) => [s, STATUS_LABEL[s]] as const),
          chosen,
          (s) => {
            chosen = s as ApplicationStatus;
          },
        ),
        areaField('m-text', 'Job description', '', (v) => (entry.description = v), {
          hint: 'Paste it: postings disappear, and it is needed for a resume or the interview.',
        }),
        problem,
        h(
          'div',
          { class: 'actions' },
          button(
            'Add',
            () => {
              problem.hidden = entry.title.trim() !== '' && entry.company.trim() !== '';
              if (!problem.hidden) return;
              close();
              controller.tracker.add(entry, chosen);
            },
            { css: 'primary' },
          ),
          button('Cancel', close),
        ),
      ];
    });
  };

  const search = h('input', {
    type: 'search',
    id: 'tracker-search',
    'aria-label': 'Find an application',
    placeholder: 'Title, company, notes',
    oninput: (e: Event) => {
      text = (e.target as HTMLInputElement).value;
      show(controller.store.get());
    },
  });
  const groups = (Object.entries(APPLICATION_DATASETS) as [ApplicationDatasetId, { label: string }][])
    .filter(([id]) => id !== 'rejected')
    .map(([id, { label }]) => [id, label] as const);
  const statusField = select(
    'tracker-status',
    [['', 'All'], ['open', 'Still open'], ...groups, ...APPLICATION_STATUSES.map((s) => [s, STATUS_LABEL[s]] as const)],
    status,
    (value) => {
      status = value as typeof status;
      show(controller.store.get());
    },
    'Status',
  );
  const stamp = () => now().toISOString().slice(0, 10);
  const element = h(
    'section',
    { class: 'step', 'aria-labelledby': 'tracker-heading', 'data-testid': 'tracker-step' },
    h('h2', { id: 'tracker-heading' }, 'Application tracker'),
    h('p', { class: 'lead' }, 'Everything stays in this browser. The status history is written for you.'),
    coming,
    h(
      'div',
      { class: 'toolbar' },
      search,
      statusField,
      modes,
      button('Add an application', addEntry, { 'data-testid': 'add-application' }),
      button('Export CSV', () =>
        downloadFile(
          `applications-${stamp()}.csv`,
          'text/csv;charset=utf-8',
          applicationsToCsv(controller.store.get().applications),
        ),
      ),
      button('Export Excel', () =>
        downloadFile(
          `applications-${stamp()}.xlsx`,
          XLSX_MIME,
          applicationsToXlsx(controller.store.get().applications),
        ),
      ),
    ),
    shown,
    body,
  );
  show(controller.store.get());
  return {
    element,
    update: (state, before) => {
      if (changed(state, before, 'applications')) show(state);
      return true;
    },
  };
};
