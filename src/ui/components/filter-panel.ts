/**
 * The filters above the results: the ones used most in a bar that stays in view, all others in a drawer,
 * the active ones as chips that can be removed one by one, and saved searches.
 */
import type { Controller } from '../../app/controller';
import {
  activeFilters,
  isNarrowed,
  isQuickOn,
  POSTED,
  QUICK_FILTERS,
  SORTS,
  type Filters,
  type Posted,
  type Sort,
} from '../../app/filters';
import { countResults, filterImpact, type AppState } from '../../app/store';
import { INDUSTRIES } from '../../knowledge/industries';
import { COUNTRIES } from '../../knowledge/places';
import { LANGUAGES } from '../../knowledge/languages';
import { LEVELS } from '../../knowledge/titles';
import { ARRANGEMENT_LABEL, type ArrangementKind } from '../../match/arrangement';
import { EMPLOYMENT_TYPES } from '../../match/employment';
import { sourceInfo } from '../../jobs/source-factory';
import { APPLICATION_STATUSES, STATUS_LABEL, type ApplicationStatus } from '../../tracker/application';
import { h, mount } from '../dom';
import { icon } from '../icons';
import { promptDialog } from './dialog';
import {
  afterPause,
  button,
  checkbox,
  checkGroup,
  listField,
  numberField,
  select,
  selectField,
  textField,
  type Option,
} from './forms';

export const CURRENCIES = ['EUR', 'USD', 'GBP', 'INR', 'CHF', 'SEK', 'DKK', 'NOK', 'PLN', 'CAD', 'AUD', 'SGD', 'AED'];

export const countryOptions = (empty: string): Option[] => [
  ['', empty],
  ...[...COUNTRIES].sort((a, b) => a.name.localeCompare(b.name)).map((c) => [c.code, c.name] as const),
];
const named = (empty: string, names: readonly string[]): Option[] => [
  ['', empty],
  ...names.map((n) => [n, n] as const),
];
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

function moreFilters(controller: Controller, state: AppState): HTMLElement {
  const f = state.filters;
  const set = (change: Partial<Filters>) => controller.setFilters(change);
  const sources = [...new Set(state.results.map((r) => r.job.source))];
  const group = (title: string, ...fields: (HTMLElement | null)[]) =>
    h('fieldset', { class: 'filter-group' }, h('legend', {}, title), fields);
  return h(
    'div',
    { class: 'filter-grid' },
    group(
      'Can I take it?',
      checkbox('f-eligible-now', 'Immediately eligible jobs only', f.eligibleNow, (eligibleNow) =>
        set({ eligibleNow }),
      ),
      checkbox('f-from-home', 'Remote from my current location', f.remoteFromHome, (remoteFromHome) =>
        set({ remoteFromHome }),
      ),
      checkbox('f-worldwide', 'Worldwide remote', f.remoteWorldwide, (remoteWorldwide) => set({ remoteWorldwide })),
      checkbox('f-moving', 'Relocation opportunities', f.moving, (moving) => set({ moving })),
      checkbox('f-visa', 'Visa sponsorship available', f.visa, (visa) => set({ visa })),
      checkbox('f-relocation', 'Helps with relocation', f.relocation, (relocation) => set({ relocation })),
      checkbox('f-check', 'Include jobs requiring verification', f.showCheck, (showCheck) => set({ showCheck })),
      checkbox('f-blocked', 'Exclude restricted opportunities', !f.showBlocked, (on) => set({ showBlocked: !on })),
    ),
    group(
      'Job',
      textField(
        'f-title',
        'Title contains',
        f.title,
        afterPause((title) => set({ title })),
        { live: true },
      ),
      textField(
        'f-company',
        'Company contains',
        f.company,
        afterPause((company) => set({ company })),
        { live: true },
      ),
      selectField(
        'f-industry',
        'Industry',
        named(
          'Any',
          INDUSTRIES.map(([name]) => name),
        ),
        f.industry,
        (industry) => set({ industry }),
      ),
      listField('f-skills', 'Asks for all of these skills', f.skills, (skills) => set({ skills }), {
        placeholder: 'e.g. Java, SQL',
      }),
      listField('f-exclude', 'Leave out jobs that mention', f.excludeWords, (excludeWords) => set({ excludeWords })),
    ),
    group(
      'Place',
      selectField('f-country', 'Country', countryOptions('Any'), f.country, (country) => set({ country })),
      textField(
        'f-city',
        'City',
        f.city,
        afterPause((city) => set({ city })),
        { live: true },
      ),
      checkGroup<ArrangementKind>(
        'f-arrangement',
        'Way of working',
        Object.entries(ARRANGEMENT_LABEL) as [ArrangementKind, string][],
        f.arrangements,
        (arrangements) => set({ arrangements }),
      ),
      selectField(
        'f-language',
        'Language',
        named(
          'Any',
          LANGUAGES.map((l) => l.name),
        ),
        f.language,
        (language) => set({ language }),
      ),
    ),
    group(
      'Conditions',
      h(
        'div',
        { class: 'field-row' },
        numberField('f-salary-min', 'Yearly salary from', f.salaryMin, (salaryMin) => set({ salaryMin }), {
          step: 1000,
        }),
        numberField('f-salary-max', 'to', f.salaryMax, (salaryMax) => set({ salaryMax }), { step: 1000 }),
      ),
      selectField(
        'f-currency',
        'Currency',
        CURRENCIES.map((c) => [c, c]),
        f.currency,
        (currency) => set({ currency }),
      ),
      checkbox('f-no-salary', 'Keep jobs without a salary in this currency', f.keepWithoutSalary, (keepWithoutSalary) =>
        set({ keepWithoutSalary }),
      ),
      h(
        'div',
        { class: 'field-row' },
        numberField('f-years-min', 'Years asked for, from', f.yearsMin, (yearsMin) => set({ yearsMin })),
        numberField('f-years-max', 'to', f.yearsMax, (yearsMax) => set({ yearsMax })),
      ),
      checkGroup(
        'f-level',
        'Level',
        LEVELS.map((l) => [l, capital(l)] as const),
        f.levels,
        (levels) => set({ levels }),
      ),
      checkGroup(
        'f-employment',
        'Contract',
        EMPLOYMENT_TYPES.map((t) => [t, capital(t)] as const),
        f.employment,
        (e) => set({ employment: e }),
      ),
    ),
    group(
      'Posting',
      selectField('f-posted', 'Posted', Object.entries(POSTED), f.posted, (posted) =>
        set({ posted: posted as Posted }),
      ),
      f.posted === 'custom'
        ? h(
            'div',
            { class: 'field-row' },
            textField('f-from', 'From', f.postedFrom, (postedFrom) => set({ postedFrom }), { type: 'date' }),
            textField('f-to', 'To', f.postedTo, (postedTo) => set({ postedTo }), { type: 'date' }),
          )
        : null,
      checkbox('f-no-date', 'Keep jobs without a date', f.keepWithoutDate, (keepWithoutDate) =>
        set({ keepWithoutDate }),
      ),
      numberField(
        'f-max-score',
        'Highest score',
        f.maxScore === 100 ? 0 : f.maxScore,
        (max) => set({ maxScore: max > 0 && max < 100 ? max : 100 }),
        { max: 100 },
      ),
      sources.length > 1
        ? checkGroup(
            'f-source',
            'Found on',
            sources.map((id) => [id, sourceInfo(id).name] as const),
            f.sources,
            (ids) => set({ sources: ids }),
          )
        : null,
      selectField(
        'f-status',
        'Application status',
        [['', 'Any'], ...APPLICATION_STATUSES.map((s) => [s, STATUS_LABEL[s]] as const)],
        f.status,
        (status) => set({ status: status as ApplicationStatus | '' }),
      ),
      checkbox('f-hide-applied', 'Hide jobs I applied to', f.hideApplied, (hideApplied) => set({ hideApplied })),
      checkbox('f-hide-rejected', 'Hide jobs that rejected me', f.hideRejected, (hideRejected) =>
        set({ hideRejected }),
      ),
      checkbox('f-hide-dismissed', 'Hide jobs I am not interested in', f.hideDismissed, (hideDismissed) =>
        set({ hideDismissed }),
      ),
    ),
  );
}

export interface FilterPanel {
  readonly element: HTMLElement;
  update(state: AppState): void;
}

export function filterPanel(controller: Controller, now: () => Date): FilterPanel {
  const state = controller.store.get();
  const f = state.filters;
  const set = (change: Partial<Filters>) => controller.setFilters(change);
  const setText = afterPause((text) => set({ text }));
  const output = h('output', { id: 'min-score-value', for: 'min-score' }, f.minScore);
  const savedLabel = h('span', { id: 'saved-count' });
  const chips = h('ul', { class: 'filter-chips', 'aria-label': 'Active filters', 'data-testid': 'filter-chips' });
  const presets = h('div', { class: 'presets' });
  const grid = h('div', {});
  const count = h('span', {});
  const showJobs = button('', () => drawer.close(), { css: 'primary', 'data-testid': 'close-filters' });
  // The browser's own dialog: keeps the focus inside, closes with Escape and gives the focus back.
  const drawer = h(
    'dialog',
    { class: 'dialog drawer', 'aria-labelledby': 'drawer-title', 'data-testid': 'more-filters' },
    h(
      'div',
      { class: 'drawer-head' },
      h('h2', { id: 'drawer-title' }, 'All filters'),
      button('×', () => drawer.close(), { css: 'icon-button', 'aria-label': 'Close filters' }),
    ),
    grid,
    h(
      'div',
      { class: 'drawer-foot' },
      showJobs,
      button('Reset filters', () => {
        controller.search.clearFilters();
        fillGrid();
      }),
    ),
  );
  // A click beside the drawer closes it.
  drawer.addEventListener('click', (event) => {
    if (event.target === drawer) drawer.close();
  });
  drawer.addEventListener('close', () => mount(grid));
  /** Built when it is opened: country and language lists are long, and the fields then show what is active now. */
  const fillGrid = (focus?: string) => {
    mount(grid, moreFilters(controller, controller.store.get()));
    if (focus) document.getElementById(focus)?.focus();
  };
  const more = button(
    [icon('filter'), 'All filters', count],
    () => {
      fillGrid();
      drawer.showModal();
    },
    { css: 'secondary with-icon', 'aria-haspopup': 'dialog', 'data-testid': 'open-filters' },
  );
  const quick = Object.entries(QUICK_FILTERS).map(([key, { label, on, off }]) => {
    const id = key as keyof typeof QUICK_FILTERS;
    const element = button(label, () => set(isQuickOn(controller.store.get().filters, id) ? off : on), {
      css: 'quick',
      'data-testid': `quick-${id}`,
    });
    return { id, element };
  });
  const slider = h('input', {
    id: 'min-score',
    type: 'range',
    min: 0,
    max: 90,
    step: 5,
    value: String(f.minScore),
    oninput: (e: Event) => set({ minScore: Number((e.target as HTMLInputElement).value) }),
  });
  const text = h('input', {
    id: 'filter-text',
    type: 'search',
    placeholder: 'Title, company, place',
    'aria-label': 'Filter by title, company or place',
    value: f.text,
    oninput: (e: Event) => setText((e.target as HTMLInputElement).value),
  });
  const remote = checkbox('remote-only', 'Remote only', f.remoteOnly, (remoteOnly) => set({ remoteOnly }));
  const blocked = checkbox('show-blocked', 'Also ineligible jobs', f.showBlocked, (showBlocked) =>
    set({ showBlocked }),
  );
  const saved = checkbox('saved-only', savedLabel, f.savedOnly, (savedOnly) => set({ savedOnly }));
  const sort = select('sort', Object.entries(SORTS), f.sort, (value) => set({ sort: value as Sort }));

  const element = h(
    'div',
    { class: 'filters' },
    h(
      'div',
      { class: 'toolbar', role: 'group', 'aria-label': 'Filters' },
      text,
      h('span', { class: 'slider' }, h('label', { for: 'min-score' }, 'Minimum score ', output), slider),
      remote,
      blocked,
      saved,
      h('label', { for: 'sort', class: 'inline-field' }, 'Sort ', sort),
    ),
    h(
      'div',
      { class: 'filter-more-row' },
      h(
        'div',
        { class: 'quick-filters', role: 'group', 'aria-label': 'Quick filters' },
        quick.map((q) => q.element),
      ),
      more,
      presets,
    ),
    chips,
    drawer,
  );

  let last: AppState | undefined;
  const check = (label: HTMLElement, on: boolean) => {
    const input = label.querySelector('input');
    if (input) input.checked = on;
  };
  const update = (next: AppState) => {
    const filters = next.filters;
    savedLabel.textContent = `Saved (${Object.keys(next.saved).length})`;
    const { shown } = countResults(next, now());
    showJobs.textContent = `Show ${shown} job${shown === 1 ? '' : 's'}`;
    output.textContent = String(filters.minScore);
    slider.value = String(filters.minScore);
    if (document.activeElement !== text) text.value = filters.text;
    check(remote, filters.remoteOnly);
    check(blocked, filters.showBlocked);
    check(saved, filters.savedOnly);
    sort.value = filters.sort;

    for (const { id, element: toggle } of quick) toggle.setAttribute('aria-pressed', String(isQuickOn(filters, id)));

    const active = activeFilters(filters);
    const impact = filterImpact(next, now());
    const hidden = active.filter((chip) => !['remoteOnly', 'text'].includes(chip.id)).length;
    count.textContent = hidden ? ` (${hidden})` : '';
    mount(
      chips,
      ...active.map((chip) =>
        h(
          'li',
          { class: 'chip' },
          h(
            'span',
            { class: 'chip-text' },
            chip.text,
            impact[chip.id]
              ? h('span', { class: 'chip-count', title: `Hides ${impact[chip.id]} jobs` }, ` hides ${impact[chip.id]}`)
              : null,
          ),
          h(
            'button',
            {
              type: 'button',
              class: 'chip-remove',
              'aria-label': `Remove filter ${chip.text}`,
              onclick: () => clear(chip.clear),
            },
            '×',
          ),
        ),
      ),
      active.length > 0 || isNarrowed(filters)
        ? h(
            'li',
            {},
            button('Clear all filters', () => clear(), { css: 'link', 'data-testid': 'clear-filters' }),
          )
        : null,
    );
    mount(
      presets,
      ...next.presets.map((p) =>
        h(
          'span',
          { class: 'chip', 'data-testid': 'preset' },
          button(p.name, () => controller.search.usePreset(p.id), {
            css: 'chip-text',
            'aria-label': `Use saved search ${p.name}`,
          }),
          button('×', () => controller.search.removePreset(p.id), {
            css: 'chip-remove',
            'aria-label': `Delete saved search ${p.name}`,
          }),
        ),
      ),
      button(
        'Save this search',
        () => promptDialog('Save this search', 'Name', '', (name) => controller.search.savePreset(name)),
        { css: 'link' },
      ),
    );
    // The two dates appear with "Between dates".
    if (last && last.filters.posted !== filters.posted && drawer.open) fillGrid('f-posted');
    last = next;
  };
  const clear = (change?: Partial<Filters>) => {
    if (change) set(change);
    else controller.search.clearFilters();
    text.focus();
  };
  update(state);
  return { element, update };
}
