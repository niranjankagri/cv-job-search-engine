/** Feedback through the whole app: optional, kept, reversible, part of the backup. */
import { describe, expect, it } from 'vitest';
import { Controller } from '../../src/app/controller';
import { AppStorage } from '../../src/app/storage';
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
  return { controller, state: () => controller.store.get(), store };
}
const order = (state: ReturnType<Controller['store']['get']>) => state.results.map((r) => r.job.id);

describe('personal recommendations', () => {
  it('change nothing until they are switched on, and nothing after they are switched off', async () => {
    const { controller, state } = await searched();
    const before = order(state());
    const scores = Object.fromEntries(state().results.map((r) => [r.job.id, r.score]));
    controller.recommendations.give(state().results[0]!.job, 'company');
    controller.search.rescore();
    expect(order(state())).toEqual(before);

    controller.data.setSettings({ learnPreferences: true });
    expect(state().results.some((r) => r.preference)).toBe(true);
    expect(Object.fromEntries(state().results.map((r) => [r.job.id, r.score]))).toEqual(scores);
    expect(new Set(order(state()))).toEqual(new Set(before));

    controller.data.setSettings({ learnPreferences: false });
    expect(order(state())).toEqual(before);
  });

  it('one learned preference can be switched off, all can be forgotten', async () => {
    const { controller, state } = await searched();
    const { job } = state().results[0]!;
    controller.data.setSettings({ learnPreferences: true });
    controller.recommendations.give(job, 'company');
    controller.search.rescore();
    const own = () => state().results.find((r) => r.job.id === job.id)!.preference;
    expect(own()?.points).toBeLessThan(0);
    const [signal] = Object.values(state().feedback).map(
      ({ facts }) => `company:${facts.company.toLowerCase().replace(/\W/g, '')}`,
    );
    controller.recommendations.setMuted(signal!, true);
    expect(own()).toBeUndefined();
    controller.recommendations.setMuted(signal!, false);
    expect(own()).toBeDefined();
    controller.recommendations.reset();
    expect(own()).toBeUndefined();
    expect(state().feedback).toEqual({});
  });

  it('undo takes back the feedback and what came with it', async () => {
    const { controller, state } = await searched();
    const [first, second] = state().results.map((r) => r.job);
    controller.recommendations.give(first!, 'wrong-location');
    expect(state().dismissed).toContain(first!.id);
    state().status.undo?.();
    expect(state().dismissed).not.toContain(first!.id);
    controller.recommendations.give(second!, 'already-applied');
    expect(state().applications[second!.id]?.status).toBe('applied');
    expect(state().dismissed).not.toContain(second!.id);
    state().status.undo?.();
    expect(state().applications).toEqual({});
    expect(state().feedback).toEqual({});
  });

  it('is kept after a reload, in a backup, and gone after "forget everything"', async () => {
    const { controller, state, store } = await searched();
    controller.recommendations.give(state().results[0]!.job, 'relevant');
    const feedback = state().feedback;
    expect(new AppStorage(store).load('feedback')).toEqual(feedback);
    const other = await searched();
    expect(other.controller.data.importBackup(controller.data.exportBackup())).toBe(true);
    expect(other.state().feedback).toEqual(feedback);
    controller.forgetEverything();
    expect(state().feedback).toEqual({});
    expect(new AppStorage(store).load('feedback')).toEqual({});
  });
});
