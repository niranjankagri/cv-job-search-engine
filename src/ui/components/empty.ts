/** What a page shows while it has nothing: why, and what to do next. */
import { h, type Child } from '../dom';

export const emptyState = (title: string, text: Child | Child[], ...actions: Child[]): HTMLElement =>
  h(
    'div',
    { class: 'empty', 'data-testid': 'empty' },
    h('h3', {}, title),
    h('p', {}, text),
    actions.length ? h('div', { class: 'actions' }, actions) : null,
  );

/** Grey shapes in the place of what is loading. */
export const skeletons = (count: number): HTMLElement =>
  h(
    'div',
    { class: 'skeletons', 'aria-hidden': 'true', 'data-testid': 'skeletons' },
    Array.from({ length: count }, () =>
      h('div', { class: 'skeleton' }, h('span', { class: 'round' }), h('span', {}, h('i'), h('i'), h('i'))),
    ),
  );
