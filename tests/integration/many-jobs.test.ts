/** The features that look at every job, with as many jobs as a search over all boards and companies brings. */
import { describe, expect, it } from 'vitest';
import { filterImpact, visibleResults } from '../../src/app/store';
import { buildReport } from '../../src/insights/report';
import { Controller } from '../../src/app/controller';
import { AppStorage } from '../../src/app/storage';
import { MemoryStore } from '../../src/jobs/cache';
import { dedupe } from '../../src/jobs/dedupe';
import { fixtureForUrl, sampleCv } from '../builders/fixtures';
import { TODAY } from '../builders/job-builder';

const AMOUNT = 3000;
/** Milliseconds; a laptop needs a small part of it, a busy CI machine more. */
const LIMIT = 3000;

const timed = (work: () => unknown): number => {
  const start = performance.now();
  work();
  return performance.now() - start;
};

describe(`${AMOUNT} jobs`, () => {
  it('are merged, ranked by the own choices, filtered and reported fast enough', async () => {
    const controller = new Controller({
      storage: new AppStorage(new MemoryStore()),
      http: async (url) => fixtureForUrl(url),
      now: () => TODAY,
      loadSample: async (name) => sampleCv(name as 'nurse'),
      wait: async () => undefined,
    });
    await controller.readSample('software-tester');
    await controller.findJobs();
    const state = () => controller.store.get();
    const jobs = Array.from({ length: AMOUNT }, (_, i) => {
      const job = state().jobs[i % state().jobs.length]!;
      return { ...job, id: `many:${i}`, title: `${job.title} ${i}`, url: `https://example.com/jobs/${i}` };
    });
    expect(timed(() => dedupe(jobs))).toBeLessThan(LIMIT);
    controller.store.update({ jobs });
    controller.search.rescore();
    expect(state().results).toHaveLength(AMOUNT);

    controller.recommendations.give(state().results[0]!.job, 'company');
    expect(timed(() => controller.data.setSettings({ learnPreferences: true }))).toBeLessThan(LIMIT);
    controller.setFilters({ ...state().filters, minScore: 40, remoteOnly: true });
    expect(timed(() => [visibleResults(state(), TODAY), filterImpact(state(), TODAY)])).toBeLessThan(LIMIT);
    const { results, seen, applications } = state();
    expect(timed(() => buildReport('week', { results, seen, applications, now: TODAY }))).toBeLessThan(LIMIT);
    // The whole test does far more than one step, next to all the other test files.
  }, 30_000);
});

describe('what earlier versions stored', () => {
  it('stays: saved jobs and applications, next to the new parts that start empty', async () => {
    const store = new MemoryStore();
    const visit = () =>
      new Controller({
        storage: new AppStorage(store),
        http: async (url) => fixtureForUrl(url),
        now: () => TODAY,
        loadSample: async (name) => sampleCv(name as 'nurse'),
        wait: async () => undefined,
      });
    const first = visit();
    await first.readSample('software-tester');
    await first.findJobs();
    const [one, two] = first.store.get().results.map((r) => r.job);
    first.toggleSaved(one!);
    first.tracker.setStatus(two!, 'applied');
    const { saved, applications } = first.store.get();
    // Version 2.1 knew none of these.
    for (const slot of ['feedback', 'mutedSignals', 'reports', 'health']) store.removeItem(`cvjse:v2:${slot}`);

    const later = visit().store.get();
    expect(later).toMatchObject({ saved, applications, feedback: {}, health: {} });
    expect(later.settings.learnPreferences).toBe(false);
  });

  it('another profile ranks the same jobs anew and keeps what was saved', async () => {
    const controller = new Controller({
      storage: new AppStorage(new MemoryStore()),
      http: async (url) => fixtureForUrl(url),
      now: () => TODAY,
      loadSample: async (name) => sampleCv(name as 'nurse'),
      wait: async () => undefined,
    });
    const state = () => controller.store.get();
    await controller.readSample('software-tester');
    controller.data.saveProfileAs('Testing');
    await controller.findJobs();
    const best = state().results[0]!;
    controller.toggleSaved(best.job);
    await controller.readSample('nurse');
    controller.data.saveProfileAs('Nursing');
    await controller.findJobs();
    expect(state().results[0]?.job.title).toMatch(/nurse/i);
    expect(Object.keys(state().saved)).toEqual([best.job.id]);
    controller.data.useProfile(state().profiles.find((p) => p.name === 'Testing')!.id);
    await controller.findJobs();
    expect(state().results[0]).toMatchObject({ job: { id: best.job.id }, score: best.score });
  });
});
