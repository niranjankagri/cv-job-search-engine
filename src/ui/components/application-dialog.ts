/** Everything about one application: status, dates, people, notes, documents and history. */
import type { Controller } from '../../app/controller';
import { safeUrl } from '../../jobs/valid-job';
import {
  STATUS_LABEL,
  APPLICATION_STATUSES,
  type ApplicationFields,
  type ApplicationStatus,
} from '../../tracker/application';
import { dateText, h, mount } from '../dom';
import { confirmDialog, openDialog } from './dialog';
import { areaField, button, selectField, textField } from './forms';

export function openApplication(controller: Controller, id: string): void {
  const state = controller.store.get();
  const application = state.applications[id];
  if (!application) return;
  const { job } = application;
  const save = (fields: ApplicationFields) => controller.tracker.edit(id, fields);
  const names = (kind: 'resume' | 'letter') =>
    state.documents.filter((d) => d.kind === kind && !('draft' in d && d.draft)).map((d) => d.name);
  // A version that was deleted stays named in the application.
  const versions = (kind: 'resume' | 'letter', current = '') =>
    [['', 'Not noted'], ...[...new Set([...(current ? [current] : []), ...names(kind)])].map((n) => [n, n])] as [
      string,
      string,
    ][];

  openDialog(
    job.title,
    (close) => {
      const history = h('ol', { class: 'history' });
      const showHistory = () =>
        mount(
          history,
          ...(controller.store.get().applications[id]?.history ?? []).map((change) =>
            h('li', {}, h('time', { datetime: change.at }, dateText(change.at)), ` ${STATUS_LABEL[change.status]}`),
          ),
        );
      const interviews = h('ul', { class: 'interviews' });
      const showInterviews = () => {
        const list = controller.store.get().applications[id]?.interviews ?? [];
        mount(
          interviews,
          ...list.map((at) =>
            h(
              'li',
              {},
              dateText(at),
              ' ',
              button(
                'Remove',
                () => {
                  save({ interviews: list.filter((other) => other !== at) });
                  showInterviews();
                },
                { css: 'link', 'aria-label': `Remove interview ${dateText(at)}` },
              ),
            ),
          ),
        );
      };
      showHistory();
      showInterviews();
      const nextInterview = h('input', { id: 'a-interview', type: 'datetime-local' });
      const url = safeUrl(job.url);
      return [
        h('p', { class: 'facts' }, [job.company, job.location, job.salary].filter(Boolean).join(' · ')),
        url
          ? h('p', {}, h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, 'Original posting'))
          : null,
        h(
          'div',
          { class: 'form-grid' },
          selectField(
            'a-status',
            'Status',
            APPLICATION_STATUSES.map((s) => [s, STATUS_LABEL[s]] as const),
            application.status,
            (status) => {
              controller.tracker.setStatus(job, status as ApplicationStatus);
              showHistory();
            },
          ),
          textField('a-applied', 'Applied on', application.appliedOn ?? '', (appliedOn) => save({ appliedOn }), {
            type: 'date',
          }),
          textField('a-follow', 'Follow up on', application.followUpOn ?? '', (followUpOn) => save({ followUpOn }), {
            type: 'date',
          }),
          h(
            'div',
            { class: 'field' },
            h('label', { for: 'a-interview' }, 'Interviews'),
            interviews,
            h(
              'div',
              { class: 'inline' },
              nextInterview,
              button(
                'Add',
                () => {
                  if (!nextInterview.value) return;
                  const list = controller.store.get().applications[id]?.interviews ?? [];
                  save({ interviews: [...new Set([...list, nextInterview.value])].sort() });
                  nextInterview.value = '';
                  showInterviews();
                },
                { 'aria-label': 'Add interview' },
              ),
            ),
          ),
          textField('a-recruiter', 'Recruiter or contact', application.recruiter ?? '', (recruiter) =>
            save({ recruiter }),
          ),
          textField('a-salary', 'Salary you asked for', application.salaryExpectation ?? '', (salaryExpectation) =>
            save({ salaryExpectation }),
          ),
          selectField(
            'a-resume',
            'Resume sent',
            versions('resume', application.resumeVersion),
            application.resumeVersion ?? '',
            (resumeVersion) => save({ resumeVersion }),
          ),
          selectField(
            'a-letter',
            'Cover letter sent',
            versions('letter', application.letterVersion),
            application.letterVersion ?? '',
            (letterVersion) => save({ letterVersion }),
          ),
        ),
        areaField('a-notes', 'Notes', application.notes ?? '', (notes) => save({ notes })),
        areaField(
          'a-feedback',
          'Feedback after a rejection',
          application.feedback ?? '',
          (feedback) => save({ feedback }),
          {
            rows: 3,
          },
        ),
        h('h3', {}, 'History'),
        history,
        job.description
          ? h('details', {}, h('summary', {}, 'Job description'), h('div', { class: 'description' }, job.description))
          : null,
        h(
          'div',
          { class: 'actions' },
          button('Done', close, { css: 'primary' }),
          button('Prepare the interview', () => {
            close();
            controller.letters.prepareInterview({ title: job.title, company: job.company, text: job.description }, id);
          }),
          button(
            'Delete application',
            () =>
              confirmDialog(
                'Delete this application?',
                `"${job.title}" with its notes and history is removed from this browser. This cannot be undone.`,
                'Delete',
                () => {
                  close();
                  controller.tracker.remove(id);
                },
              ),
            { css: 'link danger' },
          ),
        ),
      ];
    },
    'wide',
  );
}
