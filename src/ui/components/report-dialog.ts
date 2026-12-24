/** A weekly or monthly report: made when it is opened, to read here or to take along as a table or PDF. */
import { visibleResults, type AppState } from '../../app/store';
import { datasetFilters } from '../../app/filters';
import type { Controller } from '../../app/controller';
import {
  buildReport,
  PERIODS,
  reportToBlocks,
  reportToCsv,
  type Period,
  type ReportSection,
} from '../../insights/report';
import { dateText, h } from '../dom';
import { downloadFile } from '../download';
import { downloadPdf } from '../export';
import { openDialog } from './dialog';
import { button } from './forms';

const table = ({ id, title, note, columns, rows, empty }: ReportSection): HTMLElement =>
  h(
    'section',
    { class: 'report-section', 'data-testid': `report-${id}` },
    h('h3', { id: `report-${id}` }, title),
    note ? h('p', { class: 'hint' }, note) : null,
    rows.length
      ? h(
          'table',
          { class: 'report-table', 'aria-labelledby': `report-${id}` },
          h(
            'thead',
            {},
            h(
              'tr',
              {},
              columns.map((name) => h('th', { scope: 'col' }, name)),
            ),
          ),
          h(
            'tbody',
            {},
            rows.map((row) =>
              h('tr', {}, h('th', { scope: 'row' }, row.item), h('td', {}, row.detail), h('td', {}, row.value)),
            ),
          ),
        )
      : h('p', {}, empty),
  );

/** The report leaves out what the user dismissed; filters of the job list do not matter. */
const inputOf = (state: AppState, now: Date) => ({
  results: visibleResults({ ...state, filters: datasetFilters('discovered', { hideDismissed: true }) }, now),
  seen: state.seen,
  applications: state.applications,
  now,
});

export function openReport(controller: Controller, period: Period, now: Date): void {
  const report = buildReport(period, inputOf(controller.store.get(), now));
  const name = (extension: string) => `job-search-${period}-${report.to}.${extension}`;
  const problem = h('p', { role: 'alert', class: 'hint' });
  controller.noteReport(period);
  openDialog(
    PERIODS[period].label,
    (close) => [
      h(
        'p',
        { class: 'hint' },
        `${dateText(report.from)} to ${dateText(report.to)}. Counted in this browser from your own searches and applications; jobs that the boards no longer list are not in it.`,
      ),
      h(
        'div',
        { class: 'actions' },
        button('Download CSV', () => downloadFile(name('csv'), 'text/csv;charset=utf-8', reportToCsv(report)), {
          css: 'primary',
        }),
        button('Download PDF', () => {
          problem.textContent = '';
          downloadPdf(name('pdf'), reportToBlocks(report)).catch((error: unknown) => {
            problem.textContent = error instanceof Error ? error.message : String(error);
          });
        }),
        button('Close', close),
      ),
      problem,
      ...report.sections.map(table),
    ],
    'wide report',
  );
}
