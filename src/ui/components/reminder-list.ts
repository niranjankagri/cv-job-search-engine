/** Interviews that are coming up and follow-ups that are due. */
import type { Controller } from '../../app/controller';
import type { Reminder } from '../../tracker/application';
import { dateText, h } from '../dom';
import { button } from './forms';
import { openApplication } from './application-dialog';

export const reminderList = (reminders: readonly Reminder[], controller: Controller): HTMLElement | null =>
  reminders.length === 0
    ? null
    : h(
        'section',
        { class: 'panel reminders', 'aria-labelledby': 'reminder-heading', 'data-testid': 'reminders' },
        h('h3', { id: 'reminder-heading' }, 'Coming up'),
        h(
          'ul',
          {},
          reminders.slice(0, 8).map(({ application, kind, at, overdue }) =>
            h(
              'li',
              {},
              h('strong', {}, `${kind === 'interview' ? 'Interview' : 'Follow up'} ${dateText(at)}`),
              overdue ? h('span', { class: 'badge unavailable' }, 'overdue') : null,
              ' ',
              button(
                `${application.job.title}, ${application.job.company}`,
                () => openApplication(controller, application.id),
                {
                  css: 'link',
                },
              ),
            ),
          ),
        ),
      );
