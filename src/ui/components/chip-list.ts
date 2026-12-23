/**
 * Editable list of short items (skills, titles, languages, excluded words): each item is a chip with a remove
 * button, and a text field adds new ones (Enter or comma). Used for every list in the profile editor.
 */
import { h } from '../dom';

export interface ChipListOptions<T> {
  readonly id: string;
  readonly label: string;
  readonly hint?: string;
  readonly items: readonly T[];
  readonly text: (item: T) => string;
  /** Extra class for a chip (e.g. "core" for core skills). */
  readonly chipClass?: (item: T) => string | undefined;
  /** Clicking a chip's text (e.g. switches a skill between core and other). */
  readonly onToggle?: (item: T) => void;
  readonly toggleTitle?: string;
  readonly parse: (text: string) => T | undefined;
  readonly onChange: (items: T[]) => void;
  readonly placeholder?: string;
}

export function chipList<T>(options: ChipListOptions<T>): HTMLElement {
  const { id, label, items, text, onChange } = options;
  const input = h('input', {
    id: `${id}-input`,
    type: 'text',
    placeholder: options.placeholder ?? 'Add and press Enter',
    'aria-describedby': options.hint ? `${id}-hint` : undefined,
  });
  const add = () => {
    const values = input.value
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean);
    const added = values.map(options.parse).filter((v): v is T => v !== undefined);
    const fresh = added.filter((a) => !items.some((i) => text(i).toLowerCase() === text(a).toLowerCase()));
    input.value = '';
    if (fresh.length) onChange([...items, ...fresh]);
  };
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      add();
    }
  });
  input.addEventListener('blur', () => {
    if (input.value.trim()) add();
  });

  return h(
    'div',
    { class: 'field', 'data-testid': id },
    h('label', { for: `${id}-input` }, label),
    options.hint ? h('p', { class: 'hint', id: `${id}-hint` }, options.hint) : null,
    h(
      'ul',
      { class: 'chips', 'aria-label': label },
      items.map((item) =>
        h(
          'li',
          { class: ['chip', options.chipClass?.(item)].filter(Boolean).join(' '), 'data-chip': text(item) },
          options.onToggle
            ? h(
                'button',
                {
                  type: 'button',
                  class: 'chip-text',
                  title: options.toggleTitle,
                  onclick: () => options.onToggle?.(item),
                },
                text(item),
              )
            : h('span', { class: 'chip-text' }, text(item)),
          h(
            'button',
            {
              type: 'button',
              class: 'chip-remove',
              'aria-label': `Remove ${text(item)}`,
              onclick: () => onChange(items.filter((i) => i !== item)),
            },
            '×',
          ),
        ),
      ),
    ),
    input,
  );
}
