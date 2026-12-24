/** A number on the dashboard and the list behind it are always the same jobs. */
import { describe, expect, it } from 'vitest';
import { Controller } from '../../src/app/controller';
import { datasetFilters, DEFAULT_FILTERS } from '../../src/app/filters';
import { AppStorage } from '../../src/app/storage';
import { visibleResults } from '../../src/app/store';
import { APPLICATION_DATASETS, JOB_DATASETS, type JobDatasetId } from '../../src/insights/datasets';
import { overview } from '../../src/insights/statistics';
import { MemoryStore } from '../../src/jobs/cache';
import { fixtureForUrl, sampleCv } from '../builders/fixtures';
import { TODAY } from '../builders/job-builder';

async function searched(store = new MemoryStore()) {
  const controller = new Controller({
    storage: new AppStorage(store),
    http: async (url) => fixtureForUrl(url),
    now: () => TODAY,
    loadSample: async (name) => sampleCv(name as 'nurse'),
    wait: async () => undefined,
  });
  await controller.readSample('software-tester');
  await controller.findJobs();
  const state = () => controller.store.get();
  const numbers = () =>
    overview({ ...state(), results: visibleResults({ ...state(), filters: datasetFilters('discovered') }, TODAY) });
  const shown = () => visibleResults(state(), TODAY);
  return { controller, state, numbers, shown, store };
}
const IDS = Object.keys(JOB_DATASETS) as JobDatasetId[];

describe('dashboard numbers and the lists behind them', () => {
  it.each(IDS)('%s: the list has as many jobs as the number says, whatever was filtered before', async (id) => {
    const { controller, state, numbers, shown } = await searched();
    const job = shown()[0]!.job;
    controller.search.setDismissed(job.id, true);
    controller.tracker.setStatus(shown()[0]!.job, 'rejected');
    controller.setFilters({ remoteOnly: true, text: 'zzz', minScore: 80, country: 'DE', savedOnly: true });
    controller.search.openDataset(id);
    expect(state().step).toBe('results');
    expect(shown()).toHaveLength(numbers()[id]);
  });

  it('a board and a period chosen on the dashboard hold for the list too', async () => {
    const { controller, state, shown } = await searched();
    controller.search.openDataset('discovered', { sources: ['remotive'], found: '7' });
    expect(new Set(shown().map((r) => r.job.source))).toEqual(new Set(['remotive']));
    expect(shown().length).toBe(state().results.filter((r) => r.job.source === 'remotive').length);
  });

  it('the search from before comes back, also after several numbers and a reload', async () => {
    const { controller, state, store } = await searched();
    controller.setFilters({ remoteOnly: true, minScore: 45, sort: 'newest' });
    controller.search.openDataset('strong');
    controller.search.openDataset('eligible');
    expect(state().filters).toMatchObject({ dataset: 'eligible', remoteOnly: false, sort: 'newest' });

    const later = await searched(store);
    expect(later.state().filters.dataset).toBe('eligible');
    later.controller.search.restoreFilters();
    expect(later.state().filters).toMatchObject({ dataset: '', remoteOnly: true, minScore: 45, sort: 'newest' });
    expect(later.state().previousFilters).toBeUndefined();
  });

  it('cleared filters can be brought back; without any there is nothing to bring back', async () => {
    const { controller, state } = await searched();
    controller.search.openDataset('strong');
    expect(state().previousFilters).toBeUndefined();
    controller.search.clearFilters();
    controller.search.restoreFilters();
    expect(state().filters).toEqual(DEFAULT_FILTERS);
    controller.setFilters({ visa: true });
    controller.search.clearFilters();
    expect(state().filters.visa).toBe(false);
    controller.search.restoreFilters();
    expect(state().filters.visa).toBe(true);
  });

  it('another profile gives other numbers, and the lists still fit', async () => {
    const { controller, state, numbers, shown } = await searched();
    const before = numbers();
    controller.updateProfile({ ...state().profile!, countryCode: 'US', titles: ['Registered Nurse'], skills: [] });
    expect(numbers().strong).not.toBe(before.strong);
    for (const id of IDS) {
      controller.search.openDataset(id);
      expect(shown()).toHaveLength(numbers()[id]);
    }
  });

  it('applications open with the group and the period, and an ordinary visit shows all', async () => {
    const { controller, state, numbers, shown } = await searched();
    controller.tracker.setStatus(shown()[0]!.job, 'applied');
    controller.tracker.setStatus(shown()[1]!.job, 'rejected');
    controller.openApplications('sent', '30');
    expect(state()).toMatchObject({ step: 'tracker', applicationSet: { id: 'sent', range: '30' } });
    const list = Object.values(state().applications);
    expect(list.filter(APPLICATION_DATASETS.sent.keep)).toHaveLength(numbers().sent);
    controller.goTo('tracker');
    expect(state().applicationSet).toBeUndefined();
  });

  it('new jobs are still new after a reload', async () => {
    const store = new MemoryStore();
    const first = await searched(store);
    expect(first.numbers().fresh).toBe(0);
    const { seen } = first.state();
    const [forgotten] = Object.keys(seen);
    const older = Object.fromEntries(
      Object.keys(seen)
        .slice(1)
        .map((id) => [id, '2026-12-01T00:00:00.000Z']),
    );
    new AppStorage(store).save('seen', { ...older, [forgotten!]: TODAY.toISOString() });
    const again = new Controller({
      storage: new AppStorage(store),
      http: async () => Promise.reject(new Error('offline')),
      now: () => TODAY,
      loadSample: async () => '',
    });
    await again.restore();
    expect([...again.store.get().fresh]).toEqual([forgotten]);
  });
});
