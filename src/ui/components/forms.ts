/** Labelled form controls. Every control has a visible label that belongs to it. */
import { h, type Child } from '../dom';

const valueOf = (event: Event): string =>
  (event.target as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement).value;

/** Runs `action` once typing has paused, so a long list is not filtered for every letter. */
export function afterPause(action: (value: string) => void, wait = 150): (value: string) => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return (value) => {
    clearTimeout(timer);
    timer = setTimeout(() => action(value), wait);
  };
}

interface FieldOptions {
  readonly hint?: string | undefined;
  readonly placeholder?: string;
}

const field = (id: string, label: string, control: HTMLElement, hint?: string): HTMLElement => {
  if (hint) control.setAttribute('aria-describedby', `${id}-hint`);
  return h(
    'div',
    { class: 'field' },
    h('label', { for: id }, label),
    control,
    hint ? h('p', { class: 'hint', id: `${id}-hint` }, hint) : null,
  );
};

export interface InputOptions extends FieldOptions {
  readonly type?: 'text' | 'number' | 'date' | 'datetime-local' | 'search' | 'url';
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
  /** On every key, instead of when the field is left. */
  readonly live?: boolean;
}

export function textField(
  id: string,
  label: string,
  value: string,
  onChange: (value: string) => void,
  { hint, live, type = 'text', placeholder, min, max, step }: InputOptions = {},
): HTMLElement {
  const input = h('input', { id, type, value, placeholder, min, max, step });
  input.addEventListener(live ? 'input' : 'change', (event) => onChange(valueOf(event)));
  return field(id, label, input, hint);
}

export const numberField = (
  id: string,
  label: string,
  value: number,
  onChange: (value: number) => void,
  options: InputOptions = {},
): HTMLElement =>
  textField(id, label, value ? String(value) : '', (text) => onChange(Math.max(0, Number(text) || 0)), {
    type: 'number',
    min: 0,
    ...options,
  });

export interface AreaOptions extends FieldOptions {
  readonly rows?: number;
}

export function areaField(
  id: string,
  label: string,
  value: string,
  onInput: (value: string) => void,
  { hint, rows = 5, placeholder }: AreaOptions = {},
): HTMLElement {
  const area = h('textarea', { id, rows, placeholder, oninput: (event: Event) => onInput(valueOf(event)) });
  area.value = value;
  return field(id, label, area, hint);
}

export type Option = readonly [value: string, label: string];

export function select(
  id: string,
  options: readonly Option[],
  value: string,
  onChange: (value: string) => void,
  label?: string,
): HTMLSelectElement {
  return h(
    'select',
    { id, 'aria-label': label, onchange: (event: Event) => onChange(valueOf(event)) },
    options.map(([key, text]) => h('option', { value: key, selected: key === value }, text)),
  );
}

export const selectField = (
  id: string,
  label: string,
  options: readonly Option[],
  value: string,
  onChange: (value: string) => void,
  hint?: string,
): HTMLElement => field(id, label, select(id, options, value, onChange), hint);

export const checkbox = (
  id: string,
  label: Child | Child[],
  checked: boolean,
  onChange: (value: boolean) => void,
): HTMLElement =>
  h(
    'label',
    { class: 'check', for: id },
    h('input', {
      id,
      type: 'checkbox',
      checked,
      onchange: (e: Event) => onChange((e.target as HTMLInputElement).checked),
    }),
    h('span', {}, label),
  );

/** Several of a few fixed choices. */
export const checkGroup = <T extends string>(
  id: string,
  legend: string,
  options: ReadonlyArray<readonly [T, string]>,
  chosen: readonly T[],
  onChange: (chosen: T[]) => void,
): HTMLElement => {
  // Kept here, so several can be ticked one after the other without the group being built again.
  let current = [...chosen];
  return h(
    'fieldset',
    { class: 'check-group', id },
    h('legend', {}, legend),
    options.map(([value, label]) =>
      checkbox(`${id}-${value}`, label, chosen.includes(value), (on) => {
        current = on ? [...current, value] : current.filter((v) => v !== value);
        onChange(current);
      }),
    ),
  );
};

/** "Java, SQL" <-> ['Java', 'SQL'] */
export const listField = (
  id: string,
  label: string,
  values: readonly string[],
  onChange: (values: string[]) => void,
  options: FieldOptions = {},
): HTMLElement =>
  textField(
    id,
    label,
    values.join(', '),
    (text) =>
      onChange(
        text
          .split(',')
          .map((part) => part.trim())
          .filter(Boolean),
      ),
    options,
  );

export const button = (
  label: Child | Child[],
  onclick: () => void,
  { css = 'secondary', ...attrs }: { css?: string } & Record<string, string | boolean | undefined> = {},
): HTMLButtonElement => h('button', { type: 'button', class: css, onclick, ...attrs }, label);
