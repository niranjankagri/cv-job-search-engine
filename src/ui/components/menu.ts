/**
 * A button that opens a short list of further actions. The actions are ordinary buttons, reached with Tab or the
 * arrow keys; Escape, a click elsewhere, or choosing one closes the list, and Escape gives the focus back.
 */
import { h } from '../dom';
import { button } from './forms';

export function actionMenu(label: string, title: string, id: string, items: readonly HTMLElement[]): HTMLElement {
  const panel = h('div', { class: 'menu-panel', id, role: 'group', 'aria-label': title, hidden: true }, [...items]);
  const opener = button([label, h('span', { 'aria-hidden': 'true' }, ' ▾')], () => show(panel.hidden === true), {
    'aria-expanded': 'false',
    'aria-controls': id,
    'aria-label': title,
  });
  const root = h('div', { class: 'action-menu' }, opener, panel);
  const outside = (event: Event) => {
    if (!(event.target instanceof Node) || !root.contains(event.target)) show(false);
  };
  const show = (open: boolean) => {
    panel.hidden = !open;
    opener.setAttribute('aria-expanded', String(open));
    // Towards the side that has room.
    panel.classList.remove('to-start', 'below');
    if (open && panel.getBoundingClientRect().right > document.documentElement.clientWidth - 8)
      panel.classList.add('to-start');
    if (open && panel.getBoundingClientRect().top < 8) panel.classList.add('below');
    document[open ? 'addEventListener' : 'removeEventListener']('pointerdown', outside);
  };
  const move = (step: number) => {
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next = at === -1 ? (step > 0 ? 0 : items.length - 1) : (at + step + items.length) % items.length;
    items[next]?.focus();
  };
  root.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden) {
      show(false);
      opener.focus();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (panel.hidden) show(true);
      move(event.key === 'ArrowDown' ? 1 : -1);
    }
  });
  root.addEventListener('focusout', (event) => {
    if (event.relatedTarget instanceof Node && !root.contains(event.relatedTarget)) show(false);
  });
  panel.addEventListener('click', () => show(false));
  return root;
}
