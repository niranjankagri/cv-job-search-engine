/**
 * Charts as lists: every bar has its name and number as text, so the chart is its own table and needs no colours to
 * be understood. One colour for amounts; widths and heights are set through the style object, because the page's
 * security policy forbids style attributes.
 */
import type { Count } from '../../insights/statistics';
import { h } from '../dom';

const share = (count: number, total: number): string => (total > 0 ? `${Math.round((100 * count) / total)}%` : '');

export interface BarOptions {
  /** Shows each number's share of this total. */
  readonly total?: number;
  readonly note?: (item: Count, index: number) => string;
}

/** Horizontal bars, for named groups. */
export function barChart(label: string, items: readonly Count[], { total, note }: BarOptions = {}): HTMLElement {
  const max = Math.max(1, ...items.map((item) => item.count));
  return h(
    'ol',
    { class: 'bars', 'aria-label': label },
    items.map((item, i) => {
      const bar = h('span', { class: item.count ? 'bar' : 'bar none', 'aria-hidden': 'true' });
      bar.style.setProperty('--size', `${(100 * item.count) / max}%`);
      const extra = note?.(item, i) ?? (total ? share(item.count, total) : '');
      return h(
        'li',
        { title: `${item.label}: ${item.count}${extra ? ` (${extra})` : ''}` },
        h('span', { class: 'bar-label' }, item.label),
        h('span', { class: 'bar-track' }, bar),
        h('span', { class: 'bar-value' }, h('strong', {}, item.count), extra ? ` ${extra}` : ''),
      );
    }),
  );
}

/** Vertical bars, for steps in a fixed order (weeks, score groups). `axis` says what the steps and the numbers are. */
export function columnChart(
  label: string,
  items: readonly Count[],
  axis: { steps: string; amount: string },
): HTMLElement {
  const max = Math.max(1, ...items.map((item) => item.count));
  const columns = h(
    'ol',
    { class: 'columns', 'aria-label': label },
    items.map((item) => {
      const column = h('span', { class: 'column', 'aria-hidden': 'true' });
      column.style.setProperty('--size', `${(100 * item.count) / max}%`);
      return h(
        'li',
        { title: `${item.label}: ${item.count}` },
        h('span', { class: 'column-area' }, h('span', { class: 'column-value' }, item.count || ''), column),
        h('span', { class: 'column-label' }, item.label),
        item.count ? null : h('span', { class: 'visually-hidden' }, '0'),
      );
    }),
  );
  return h(
    'div',
    { class: 'column-chart' },
    h('p', { class: 'axis', 'aria-hidden': 'true' }, axis.amount),
    columns,
    h('p', { class: 'axis steps', 'aria-hidden': 'true' }, axis.steps),
  );
}
