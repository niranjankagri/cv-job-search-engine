/** Dialogs with the browser's own <dialog>: it keeps the focus inside, closes with Escape and gives the focus back. */
import { h, type Child } from '../dom';
import { button } from './forms';

export function openDialog(title: string, content: (close: () => void) => Child[], css = ''): HTMLDialogElement {
  const dialog = h('dialog', { class: `dialog ${css}`.trim(), 'aria-labelledby': 'dialog-title' });
  const close = () => dialog.close();
  dialog.append(h('h2', { id: 'dialog-title' }, title), ...content(close).filter((c): c is Node => c instanceof Node));
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

/** Asks before something that cannot be undone. The safe answer has the focus. */
export function confirmDialog(title: string, text: string, action: string, onConfirm: () => void): void {
  const dialog = openDialog(title, (close) => [
    h('p', {}, text),
    h(
      'div',
      { class: 'actions' },
      button('Cancel', close, { 'data-testid': 'cancel' }),
      button(
        action,
        () => {
          close();
          onConfirm();
        },
        { css: 'danger', 'data-testid': 'confirm' },
      ),
    ),
  ]);
  dialog.querySelector<HTMLElement>('[data-testid="cancel"]')?.focus();
}

/** Asks for one line of text, such as a name. */
export function promptDialog(title: string, label: string, value: string, onSubmit: (text: string) => void): void {
  openDialog(title, (close) => {
    const input = h('input', { id: 'dialog-input', type: 'text', value });
    const submit = () => {
      if (!input.value.trim()) return;
      close();
      onSubmit(input.value.trim());
    };
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') submit();
    });
    return [
      h('div', { class: 'field' }, h('label', { for: 'dialog-input' }, label), input),
      h('div', { class: 'actions' }, button('Save', submit, { css: 'primary' }), button('Cancel', close)),
    ];
  })
    .querySelector<HTMLInputElement>('input')
    ?.select();
}
