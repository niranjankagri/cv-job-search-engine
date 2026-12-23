/**
 * A tiny element builder, so components read like the markup they make:
 *   h('button', { class: 'primary', onclick: go }, 'Find jobs')
 * Text is always set as text (never innerHTML): job postings come from other sites, nothing in them may run here.
 */
export type Child = Node | string | number | false | null | undefined;
type Attrs = Record<string, string | number | boolean | EventListener | undefined>;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: (Child | Child[])[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (value === undefined || value === false) continue;
    if (name.startsWith('on') && typeof value === 'function') {
      element.addEventListener(name.slice(2), value);
    } else if (name === 'checked' || name === 'value' || name === 'disabled' || name === 'selected') {
      (element as unknown as Record<string, unknown>)[name] = value;
    } else {
      element.setAttribute(name, value === true ? '' : String(value));
    }
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    element.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return element;
}

/** Replaces the children of `parent`. */
export function mount(parent: Element, ...children: Child[]): void {
  parent.replaceChildren(
    ...children.flatMap((child) =>
      child === null || child === undefined || child === false
        ? []
        : [child instanceof Node ? child : document.createTextNode(String(child))],
    ),
  );
}

/** "today", "yesterday", "5 days ago", "3 weeks ago". */
export function timeAgo(iso: string | undefined, now: Date): string {
  if (!iso) return '';
  const days = Math.floor((now.getTime() - Date.parse(iso)) / 86_400_000);
  if (Number.isNaN(days)) return '';
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.floor(days / 7)} weeks ago`;
  return `${Math.floor(days / 30)} months ago`;
}

/** "Tester at Acme Inc." as the start of a sentence: exactly one full stop. */
export const jobName = (title: string, company: string): string =>
  [title, company].filter(Boolean).join(' at ').replace(/\.$/, '');

/** "22 Dec 2026", or "22 Dec 2026, 14:05" for a time. */
export function dateText(iso: string): string {
  const time = iso.includes('T');
  // A date without a time must not move to the day before in time zones west of Greenwich.
  const date = new Date(time ? iso : `${iso}T12:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  const day = date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  return time ? `${day}, ${date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : day;
}
