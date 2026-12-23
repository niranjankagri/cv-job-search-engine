/** The saved versions of resumes or letters: open, delete, and whether they outlive the page. */
import type { Controller } from '../../app/controller';
import type { AppState } from '../../app/store';
import { dateText, h } from '../dom';
import { confirmDialog } from './dialog';
import { button } from './forms';

export const versionsOf = (state: AppState, kind: 'resume' | 'letter' | 'cv') =>
  state.documents.filter((d) => d.kind === kind && !('draft' in d && d.draft));

/** Written documents that would be gone when the page is closed. */
export const hasUnkeptWork = (state: AppState): boolean =>
  !state.settings.keepDocuments &&
  (!!state.resume?.edited ||
    !!state.letter?.edited ||
    versionsOf(state, 'resume').length + versionsOf(state, 'letter').length > 0);

export function documentPanel(
  controller: Controller,
  kind: 'resume' | 'letter',
  open: (id: string) => void,
): HTMLElement {
  const state = controller.store.get();
  const versions = versionsOf(state, kind);
  return h(
    'details',
    { class: 'panel versions no-print', 'data-testid': 'versions' },
    h('summary', {}, `Saved versions (${versions.length})`),
    versions.length
      ? h(
          'ul',
          { class: 'plain-list' },
          versions.map((d) =>
            h(
              'li',
              {},
              h('strong', {}, d.name),
              h('span', { class: 'hint' }, ` ${dateText(d.savedAt)} `),
              button('Open', () => open(d.id), { css: 'link', 'aria-label': `Open ${d.name}` }),
              button(
                'Delete',
                () =>
                  confirmDialog('Delete this version?', `"${d.name}" cannot be brought back.`, 'Delete', () =>
                    controller.data.removeDocument(d.id),
                  ),
                { css: 'link danger', 'aria-label': `Delete ${d.name}` },
              ),
            ),
          ),
        )
      : h('p', { class: 'hint' }, 'None yet. "Save version" keeps the text as it is now.'),
    state.settings.keepDocuments
      ? h('p', { class: 'hint' }, 'Kept in this browser. You can change that in the settings.')
      : h(
          'div',
          {},
          h('p', { class: 'hint' }, 'Documents are kept only until this page is closed.'),
          button('Keep my documents in this browser', () => controller.data.setSettings({ keepDocuments: true })),
        ),
  );
}
