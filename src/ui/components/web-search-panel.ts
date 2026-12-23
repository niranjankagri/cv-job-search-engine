/**
 * Links to the same search on the big job sites, which this page cannot search itself, and the way back: paste the
 * description of a job found there to get a resume for it.
 */
import type { Controller } from '../../app/controller';
import { webSearches } from '../../jobs/web-search';
import { h, mount } from '../dom';

export function webSearchPanel(controller: Controller): HTMLElement | null {
  const { profile } = controller.store.get();
  if (!profile || webSearches(profile).length === 0) return null;
  const links = h('ul', { class: 'web-links' });
  const show = (title?: string) =>
    mount(
      links,
      ...webSearches(profile, title).map((s) =>
        h(
          'li',
          {},
          h('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer', title: s.hint }, s.name),
        ),
      ),
    );
  show();

  return h(
    'section',
    { class: 'panel', 'aria-labelledby': 'web-search-heading', 'data-testid': 'web-search' },
    h('h3', { id: 'web-search-heading' }, 'Search the big job sites too'),
    profile.titles.length > 1
      ? h(
          'label',
          { class: 'inline-field', for: 'web-role' },
          'Role ',
          h(
            'select',
            { id: 'web-role', onchange: (e: Event) => show((e.target as HTMLSelectElement).value) },
            profile.titles.map((title) => h('option', { value: title }, title)),
          ),
        )
      : null,
    links,
    h('p', { class: 'hint' }, 'Opens the site with your role and place filled in. Your CV is not sent.'),
    h(
      'p',
      { class: 'panel-foot' },
      'Found a job there? ',
      h('button', { type: 'button', class: 'link', onclick: () => controller.goTo('resume') }, 'Paste its description to get a resume for it'),
    ),
  );
}
