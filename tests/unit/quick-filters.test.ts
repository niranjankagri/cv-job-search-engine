/** Quick filters are ordinary filters, and every chip says how many jobs it hides. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_FILTERS, isQuickOn, QUICK_FILTERS, type Filters } from '../../src/app/filters';
import { filterImpact, visibleResults, type AppState } from '../../src/app/store';
import { Scorer, verdictOf } from '../../src/match/scorer';
import { aJob, TODAY } from '../builders/job-builder';
import { seniorTester } from '../builders/personas';

const text = 'Java and Selenium are required. Five years of experience.';
const jobs = [
  aJob().titled('Senior QA Automation Engineer').describedAs(text).build(),
  aJob().titled('Senior QA Automation Engineer').describedAs(text).postedOn('2026-11-01T00:00:00Z').build(),
  aJob().titled('Senior QA Automation Engineer').describedAs(text).remoteFor('USA only').build(),
];
const results = new Scorer(undefined, () => TODAY).scoreAll(jobs, seniorTester().build());
const state = (change: Partial<Filters>) =>
  ({
    results,
    saved: {},
    applications: {},
    dismissed: [],
    fresh: new Set(),
    seen: {},
    filters: { ...DEFAULT_FILTERS, ...change },
  }) as unknown as AppState;
type QuickId = keyof typeof QUICK_FILTERS;

describe('quick filters', () => {
  it.each(Object.keys(QUICK_FILTERS) as QuickId[])('%s: on and off again leaves nothing behind', (id) => {
    const on = { ...DEFAULT_FILTERS, ...QUICK_FILTERS[id].on };
    expect(isQuickOn(DEFAULT_FILTERS, id)).toBe(false);
    expect(isQuickOn(on, id)).toBe(true);
    expect({ ...on, ...QUICK_FILTERS[id].off }).toEqual(DEFAULT_FILTERS);
  });

  it('strong shows only strong matches, recent only recent ones', () => {
    const strong = visibleResults(state(QUICK_FILTERS.strong.on), TODAY);
    expect(strong.length).toBeGreaterThan(0);
    expect(strong.every((r) => verdictOf(r.score) === 'strong')).toBe(true);
    expect(visibleResults(state(QUICK_FILTERS.recent.on), TODAY).map((r) => r.job.id)).toEqual([jobs[0]!.id]);
  });
});

describe('how many jobs a filter hides', () => {
  it('counts what would come back without it', () => {
    expect(filterImpact(state({ posted: '7' }), TODAY)).toEqual({ posted: 1 });
    expect(filterImpact(state({ showBlocked: true, eligibleNow: true, posted: '7' }), TODAY)).toEqual({
      eligibleNow: 1,
      posted: 1,
    });
  });

  it('is empty without filters', () => expect(filterImpact(state({}), TODAY)).toEqual({}));
});
