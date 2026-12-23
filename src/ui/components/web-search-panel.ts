/**
 * Links to the same search on the big job sites, which this page cannot search itself, and the way back: paste the
 * description of a job found there to get a resume for it.
 */
import type { Controller } from '../../app/controller';
import { searchPlaces, webSearches } from '../../jobs/web-search';
import { h, mount } from '../dom';

export function webSearchPanel(controller: Controller): HTMLElement | null {
  const { profile } = controller.store.get();
  if (!profile || webSearches(profile).length === 0) return null;
  const places = searchPlaces(profile);
  let title = profile.titles[0];
  let place = places[0];
  const links = h('ul', { class: 'web-links' });
  const show = () =>
    mount(
      links,
      ...webSearches(profile, title, place).map((s) =>
        h('li', {}, h('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer', title: s.hint }, s.name)),
      ),
    );
  show();
  const choice = (id: string, label: string, options: readonly string[], choose: (index: number) => void) =>
    options.length > 1
      ? h(
          'label',
          { class: 'inline-field', for: id },
          `${label} `,
          h(
            'select',
            {
              id,
              onchange: (e: Event) => {
                choose((e.target as HTMLSelectElement).selectedIndex);
                show();
              },
            },
            options.map((option) => h('option', { value: option }, option)),
          ),
        )
      : null;

  return h(
    'section',
    { class: 'panel', 'aria-labelledby': 'web-search-heading', 'data-testid': 'web-search' },
    h('h3', { id: 'web-search-heading' }, 'Search the big job sites too'),
    choice('web-role', 'Role', profile.titles, (i) => (title = profile.titles[i])),
    choice(
      'web-place',
      'Place',
      places.map((p) => p.label),
      (i) => (place = places[i]),
    ),
    links,
    h('p', { class: 'hint' }, 'Opens the site with your role and place filled in. Your CV is not sent.'),
    h(
      'p',
      { class: 'panel-foot' },
      'Found a job there? ',
      h(
        'button',
        { type: 'button', class: 'link', onclick: () => controller.goTo('resume') },
        'Paste its description to get a resume for it',
      ),
    ),
  );
}
