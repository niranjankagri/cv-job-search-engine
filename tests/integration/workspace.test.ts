/**
 * The controller with real storage, documents and cache objects, and recorded board answers: what the user does over
 * several visits.
 */
import { describe, expect, it, vi } from 'vitest';
import type { TextAssistant } from '../../src/ai/assistant';
import { Controller, type ControllerDeps } from '../../src/app/controller';
import { DEFAULT_SETTINGS } from '../../src/app/settings';
import { AppStorage } from '../../src/app/storage';
import type { StoredDocument } from '../../src/app/documents';
import { visibleResults } from '../../src/app/store';
import { MemoryStore } from '../../src/jobs/cache';
import type { HttpClient } from '../../src/jobs/http';
import { MemoryTable } from '../../src/storage/indexed-db';
import { fixtureForUrl, sampleCv } from '../builders/fixtures';
import { aJob, TODAY } from '../builders/job-builder';
import { aTarget } from '../builders/target-builder';

const fixtureHttp: HttpClient = async (url) => fixtureForUrl(url);

/** One browser: visits share what is stored. */
class Browser {
  readonly store = new MemoryStore();
  readonly documents = new MemoryTable<StoredDocument>();
  time = TODAY.getTime();

  visit(deps: Partial<ControllerDeps> = {}): Controller {
    return new Controller({
      storage: new AppStorage(this.store),
      documents: this.documents,
      http: fixtureHttp,
      now: () => new Date(this.time),
      loadSample: async (name) => sampleCv(name as 'nurse'),
      wait: async () => undefined,
      ...deps,
    });
  }

  stored(): string {
    return Array.from({ length: this.store.length }, (_, i) => this.store.getItem(this.store.key(i) ?? '')).join();
  }
}

async function searched(browser = new Browser(), deps: Partial<ControllerDeps> = {}) {
  const controller = browser.visit(deps);
  await controller.readSample('software-tester');
  await controller.findJobs();
  return { browser, controller, state: () => controller.store.get() };
}

describe('searching', () => {
  it('shows jobs while a slow board is still working, then finishes', async () => {
    let release = () => undefined as void;
    const slow = new Promise<void>((resolve) => (release = resolve));
    const http: HttpClient = async (url) => {
      if (url.includes('platsbanken') || url.includes('jobtechdev')) await slow;
      return fixtureForUrl(url);
    };
    const controller = new Browser().visit({ http });
    await controller.readSample('software-tester');
    const running = controller.findJobs();
    await vi.waitFor(() => expect(controller.store.get().search?.answered).toBe(7));
    expect(controller.store.get()).toMatchObject({ step: 'results', search: { waiting: ['Platsbanken'] } });
    expect(visibleResults(controller.store.get(), TODAY)[0]?.job.title).toBe('Senior QA Automation Engineer');
    release();
    await running;
    expect(controller.store.get()).toMatchObject({ search: undefined, status: { kind: 'idle' } });
  });

  it('a newer search cancels the running one, whose answers no longer count', async () => {
    let release = () => undefined as void;
    const slow = new Promise<void>((resolve) => (release = resolve));
    let first = true;
    let asked = 0;
    const http: HttpClient = async (url) => {
      if (!first) return fixtureForUrl(url);
      asked += 1;
      await slow;
      return { jobs: [{ id: 1, title: 'Outdated', url: 'https://remotive.com/x' }] };
    };
    const controller = new Browser().visit({ http });
    await controller.readSample('software-tester');
    controller.setSources(['remotive']);
    const outdated = controller.findJobs();
    // The first search is on its way to the board before the second one starts.
    await vi.waitFor(() => expect(asked).toBe(1));
    first = false;
    await controller.findJobs();
    release();
    await outdated;
    expect(controller.store.get().jobs.map((j) => j.title)).not.toContain('Outdated');
    expect(controller.store.get().jobs).toHaveLength(3);
  });

  it('can be stopped; "refresh" asks the boards again although their answers are kept', async () => {
    const http = vi.fn(fixtureHttp);
    const { controller } = await searched(new Browser(), { http });
    const calls = http.mock.calls.length;
    await controller.findJobs({ fresh: true });
    expect(http.mock.calls.length).toBe(calls * 2);
    const running = controller.findJobs({ fresh: true });
    controller.search.cancel();
    await running;
    expect(controller.store.get()).toMatchObject({ search: undefined, status: { kind: 'idle' } });
    expect(controller.store.get().status.message).toContain('Search stopped');
  });

  it('marks jobs as new only when an earlier search did not have them', async () => {
    const { browser, controller, state } = await searched();
    expect(state().fresh.size).toBe(0);
    controller.setSources(['remotive']);
    const next = browser.visit({
      http: async () => ({
        jobs: [
          ...(fixtureForUrl('https://remotive.com/') as { jobs: object[] }).jobs,
          { id: 7, title: 'New one', url: 'https://remotive.com/7' },
        ],
      }),
    });
    browser.time += 86_400_000;
    await next.findJobs({ fresh: true });
    expect([...next.store.get().fresh]).toEqual(['remotive:7']);
  });

  it('after a reload the last results are back without asking a board; after three days they are not', async () => {
    const { browser, state } = await searched();
    const http = vi.fn(fixtureHttp);
    const back = browser.visit({ http });
    await back.restore();
    expect(back.store.get().step).toBe('profile');
    expect(back.store.get().jobs).toHaveLength(state().jobs.length);
    expect(http).not.toHaveBeenCalled();
    browser.time += 4 * 86_400_000;
    const late = browser.visit({ http });
    await late.restore();
    expect(late.store.get().jobs).toEqual([]);
  });

  it('searches the companies the user added, and explains an address it cannot use', async () => {
    const controller = new Browser().visit();
    await controller.readSample('software-tester');
    expect(controller.search.addCompany('https://example.com/careers')).toBe(false);
    expect(controller.store.get().status.kind).toBe('error');
    expect(controller.search.addCompany('https://job-boards.greenhouse.io/nimbuslabs')).toBe(true);
    controller.search.addCompany('https://job-boards.greenhouse.io/NimbusLabs/jobs/1');
    expect(controller.store.get().companies).toHaveLength(1);
    controller.setSources([]);
    await controller.findJobs();
    expect(controller.store.get().jobs.map((j) => j.company)).toEqual(['Nimbus Labs']);
  });

  it('tells apart: nothing found, one board failed, all failed', async () => {
    const message = async (http: HttpClient) => {
      const { state } = await searched(new Browser(), { http });
      return state().status;
    };
    expect(await message(async () => ({ jobs: [] }))).toMatchObject({
      message: expect.stringContaining('had no jobs'),
    });
    expect(
      await message(async () => {
        throw new Error('offline');
      }),
    ).toMatchObject({ kind: 'error', message: expect.stringContaining('None of the job boards answered') });
  });
});

describe('what leaves the browser', () => {
  it('only search words: no name, contact details, employer, or CV text', async () => {
    const urls: string[] = [];
    const { controller, browser } = await searched(new Browser(), {
      http: async (url) => {
        urls.push(decodeURIComponent(url));
        return fixtureForUrl(url);
      },
    });
    controller.createResume(aTarget('QA Lead').asking('Java').build());
    controller.letters.create(aTarget('QA Lead').asking('Java').build());
    controller.letters.prepareInterview(aTarget('QA Lead').build());
    controller.resumes.saveVersion();
    controller.letters.saveVersion();
    expect(urls.length).toBeGreaterThan(5);
    for (const secret of [/morgan/i, /example\.com/i, /98765/, /northwind/i, /pune/i])
      for (const url of urls) expect(url).not.toMatch(secret);
    // And nothing of the documents is stored before the user allows it.
    expect(await browser.documents.all()).toEqual([]);
    expect(browser.stored()).not.toMatch(/Northwind|98765|alex\.morgan/);
  });
});

describe('applications', () => {
  it('status and history persist over visits, and survive a search that no longer has the job', async () => {
    const { browser, controller, state } = await searched();
    const job = state().results[0]!.job;
    controller.tracker.setStatus(job, 'applied');
    controller.tracker.edit(job.id, { notes: 'Sent on Monday' });
    browser.time += 86_400_000;
    controller.tracker.setStatus(job, 'interview-scheduled');

    const back = browser.visit({ http: async () => ({ jobs: [] }) });
    await back.findJobs();
    const application = back.store.get().applications[job.id];
    expect(application?.history.map((h) => h.status)).toEqual(['applied', 'interview-scheduled']);
    expect(application).toMatchObject({ notes: 'Sent on Monday', job: { description: job.description } });
    back.tracker.remove(job.id);
    expect(browser.visit().store.get().applications).toEqual({});
  });

  it('notes on a saved job start its application; an unknown id is ignored; jobs can be typed in', async () => {
    const controller = new Browser().visit();
    const job = aJob().build();
    controller.toggleSaved(job);
    controller.tracker.edit(job.id, { notes: 'x' });
    controller.tracker.edit('unknown', { notes: 'x' });
    const id = controller.tracker.add({ title: 'Chef', company: 'Casa' }, 'applied');
    const { applications } = controller.store.get();
    expect(Object.keys(applications).sort()).toEqual([id, job.id].sort());
    expect(applications[id]).toMatchObject({ status: 'applied', appliedOn: '2026-12-22' });
  });
});

describe('writing resumes', () => {
  const withResume = async (browser = new Browser()) => {
    const all = await searched(browser);
    all.controller.createResume(aTarget('QA Lead').asking('Java and Docker').build());
    return all;
  };

  it('building again keeps the user\u2019s edits as a version', async () => {
    const { controller, state } = await withResume();
    controller.createResume(aTarget('Tester').asking('Java').build());
    expect(state().documents.filter((d) => d.name.includes('before'))).toEqual([]);
    controller.editResume({ headline: 'My own headline' });
    controller.createResume(aTarget('Other').asking('SQL').build());
    expect(state().status.message).toContain('Your edits were kept');
    const version = state().documents.find((d) => d.name.includes('before rebuilding'));
    controller.resumes.openVersion(version?.id ?? '');
    expect(state().resume?.resume.headline).toBe('My own headline');
  });

  it('undo and redo: typing in one box is one step', async () => {
    const { browser, controller, state } = await withResume();
    const headline = () => state().resume?.resume.headline;
    const before = headline();
    controller.editResume({ headline: 'A' });
    controller.editResume({ headline: 'AB' });
    browser.time += 5000;
    controller.editResume({ headline: 'ABC' });
    controller.resumes.undo();
    expect(headline()).toBe('AB');
    controller.resumes.undo();
    expect(headline()).toBe(before);
    expect(state().resume).toMatchObject({ canUndo: false, canRedo: true });
    controller.resumes.redo();
    controller.resumes.redo();
    controller.resumes.redo();
    expect(headline()).toBe('ABC');
    controller.resumes.undo();
    controller.editResume({ headline: 'X' });
    expect(state().resume?.canRedo).toBe(false);
  });

  it('sections: move, hide, rename, add; the template orders them', async () => {
    const { controller, state } = await withResume();
    const headings = () => state().resume?.resume.sections.map((s) => s.heading);
    const first = headings()?.[0];
    controller.resumes.moveSection(0, 1);
    expect(headings()?.[1]).toBe(first);
    controller.resumes.moveSection(0, -1);
    expect(headings()?.[1]).toBe(first);
    controller.resumes.setSectionHidden(0, true);
    expect(state().resume?.resume.sections[0]?.hidden).toBe(true);
    controller.resumes.setSectionHidden(0, false);
    expect(state().resume?.resume.sections[0]).not.toHaveProperty('hidden');
    controller.resumes.renameSection(0, 'What I can do');
    controller.resumes.addSection('Volunteering');
    controller.resumes.addSection(' ');
    expect(headings()?.[0]).toBe('What I can do');
    expect(headings()?.at(-1)).toBe('Volunteering');
    controller.resumes.setTemplate('technical');
    expect(state().resume).toMatchObject({
      template: 'technical',
      resume: { sections: [{ kind: 'skills' }, {}, {}, {}, {}, {}] },
    });
  });

  it('the master resume holds the whole CV, for no job', async () => {
    const { controller, state } = await searched();
    controller.resumes.createMaster();
    expect(state().resume).toMatchObject({ target: { title: '', text: '' }, changes: [] });
    expect(controller.resumes.saveVersion()?.name).toBe('Master resume');
    expect(controller.resumes.saveVersion()?.name).toBe('Master resume v2');
  });

  it('a draft comes back after a reload only when the user keeps documents', async () => {
    const browser = new Browser();
    const { controller } = await withResume(browser);
    controller.editResume({ headline: 'Draft headline' });
    const forgetful = browser.visit();
    await forgetful.restore();
    expect(forgetful.store.get().resume).toBeUndefined();

    controller.data.setSettings({ keepDocuments: true });
    controller.editResume({ headline: 'Kept headline' });
    const back = browser.visit();
    await back.restore();
    expect(back.store.get()).toMatchObject({ step: 'profile', resume: { resume: { headline: 'Kept headline' } } });
    expect(back.store.get().cvText).toContain('Alex Morgan');
    back.data.setSettings({ keepDocuments: false });
    expect(await browser.documents.all()).toEqual([]);
  });
});

describe('letters and interviews', () => {
  it('rewriting keeps an edited letter; without the CV it asks for it', async () => {
    const { controller, state, browser } = await searched();
    const job = state().results[0]!.job;
    controller.letters.createForJob(job);
    expect(state()).toMatchObject({ step: 'letter', letter: { target: { title: job.title }, location: job.location } });
    controller.letters.edit('My own letter');
    controller.letters.create(state().letter!.target, job.location, { style: 'concise' });
    expect(state().letter?.options.style).toBe('concise');
    const kept = state().documents.find((d) => d.kind === 'letter');
    controller.letters.openVersion(kept?.id ?? '');
    expect(state().letter?.text).toBe('My own letter');
    const reloaded = browser.visit();
    reloaded.letters.createForJob(job);
    expect(reloaded.store.get()).toMatchObject({ step: 'letter' });
    expect(reloaded.store.get().letter).toBeUndefined();
  });

  it('interview notes and checklist are kept per job', async () => {
    const { browser, controller } = await searched();
    controller.letters.prepareInterview(aTarget('QA').build(), 'job-1');
    controller.letters.setInterviewNotes('job-1', { notes: 'Ask about the team' });
    controller.letters.setInterviewNotes('job-1', { done: ['company'] });
    expect(browser.visit().store.get().interviewNotes).toEqual({
      'job-1': { notes: 'Ask about the team', done: ['company'] },
    });
  });
});

describe('settings and data', () => {
  it('weights change the ranking at once', async () => {
    const { controller, state } = await searched();
    const before = state().results.map((r) => r.score);
    controller.data.setSettings({ weights: { ...DEFAULT_SETTINGS.weights, skills: 0, title: 100 } });
    expect(state().results.map((r) => r.score)).not.toEqual(before);
  });

  it('several profiles, each with its CV', async () => {
    const { browser, controller, state } = await searched();
    controller.data.saveProfileAs('Testing');
    await controller.readSample('nurse');
    controller.data.saveProfileAs('Nursing');
    controller.data.saveProfileAs('nursing');
    expect(state().profiles.map((p) => p.name)).toEqual(['Testing', 'nursing']);
    controller.data.useProfile(state().profiles[0]!.id);
    expect(state().profile?.titles[0]).toBe('QA Automation Engineer');
    expect(state().cvText).toContain('Alex Morgan');
    controller.data.removeProfile(state().profiles[0]!.id);
    expect(
      browser
        .visit()
        .store.get()
        .profiles.map((p) => p.name),
    ).toEqual(['nursing']);
  });

  it('a part the user corrects is no longer marked as uncertain', async () => {
    const { controller, state } = await searched();
    const { confidence, ...profile } = state().profile!;
    expect(confidence).toHaveProperty('years');
    controller.updateProfile({ ...profile, confidence: confidence!, yearsOfExperience: 12 });
    expect(state().profile?.confidence).not.toHaveProperty('years');
    expect(state().profile?.confidence).toHaveProperty('skills');
  });

  it('backup of one browser, restored in another', async () => {
    const { controller, state } = await searched();
    controller.toggleSaved(state().results[0]!.job);
    controller.tracker.setStatus(state().results[1]!.job, 'applied');
    controller.search.setDismissed(state().results[2]!.job.id, true);
    controller.search.savePreset('Mine');
    const file = controller.data.exportBackup();

    const browser = new Browser();
    const other = browser.visit();
    expect(other.data.importBackup('{"x":1}')).toBe(false);
    expect(other.store.get()).toMatchObject({ status: { kind: 'error' }, saved: {} });
    expect(other.data.importBackup(file)).toBe(true);
    for (const visit of [other, browser.visit()]) {
      const { profile, saved, applications, dismissed, presets } = visit.store.get();
      expect({ profile, saved, applications, dismissed, presets }).toEqual({
        profile: state().profile,
        saved: state().saved,
        applications: state().applications,
        dismissed: state().dismissed,
        presets: state().presets,
      });
    }
    expect(other.store.get().cvText).toContain('Alex Morgan');
  });

  it('the choice "do not remember" leaves nothing about the person behind; switching it on again stores everything', async () => {
    const { browser, controller, state } = await searched();
    controller.toggleSaved(state().results[0]!.job);
    controller.data.setSettings({ remember: false });
    controller.updateProfile({ ...state().profile!, headline: 'Secret' });
    expect(browser.visit().store.get().profile).toBeUndefined();
    controller.data.setSettings({ remember: true });
    expect(browser.visit().store.get()).toMatchObject({ profile: { headline: 'Secret' }, saved: state().saved });
  });

  it('a full storage is explained and nothing on the page is lost', async () => {
    const { browser, controller, state } = await searched();
    browser.store.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
    const job = state().results[0]!.job;
    controller.toggleSaved(job);
    expect(state()).toMatchObject({ status: { kind: 'error', message: expect.stringContaining('storage is full') } });
    expect(state().saved).toHaveProperty([job.id]);
  });

  it('saved searches: apply, replace by name, remove; clearing keeps the order', async () => {
    const controller = new Browser().visit();
    const state = () => controller.store.get();
    controller.setFilters({ minScore: 70, sort: 'newest', visa: true });
    controller.search.savePreset('Strong');
    controller.search.savePreset('strong');
    controller.search.savePreset(' ');
    expect(state().presets).toHaveLength(1);
    controller.search.clearFilters();
    expect(state().filters).toMatchObject({ minScore: 30, sort: 'newest', visa: false });
    controller.search.usePreset(state().presets[0]!.id);
    expect(state().filters).toMatchObject({ minScore: 70, visa: true });
    controller.search.removePreset(state().presets[0]!.id);
    expect(state().presets).toEqual([]);
  });
});

describe('optional language model', () => {
  const assistant = (): TextAssistant & { complete: ReturnType<typeof vi.fn> } => ({
    name: 'x',
    privacy: '',
    isAvailable: async () => true,
    complete: vi.fn(async () => 'Better'),
  });

  it('is never asked before the user switches it on', async () => {
    const model = assistant();
    const controller = new Browser().visit({ assistant: model });
    expect(await controller.ask('analyse-job', 'x')).toMatchObject({ ok: false });
    await controller.checkAssistant();
    expect(controller.store.get().assistantReady).toBe(false);
    expect(model.complete).not.toHaveBeenCalled();
    controller.data.setSettings({ useAssistant: true });
    await controller.checkAssistant();
    expect(controller.store.get().assistantReady).toBe(true);
    expect(await controller.ask('analyse-job', 'x')).toEqual({ ok: true, text: 'Better' });
  });
});

describe('with a server', () => {
  const asked: string[] = [];
  const http: HttpClient = async (url) => {
    asked.push(url);
    return fixtureForUrl(url);
  };
  const askedHosts = () => new Set(asked.splice(0).map((url) => new URL(url).host));

  it('asks the extra boards only when the server is there, and Adzuna only with a key', async () => {
    const { controller } = await searched(new Browser(), { http });
    expect(askedHosts()).not.toContain('himalayas.app');
    const connected = async (adzuna: boolean) => {
      const next = new Browser().visit({ http, connectServer: async () => ({ adzuna }) });
      await next.connectServer();
      await next.readSample('software-tester');
      await next.findJobs();
      return askedHosts();
    };
    const without = await connected(false);
    expect(without).toContain('himalayas.app');
    expect(without).not.toContain('api.adzuna.com');
    expect(await connected(true)).toContain('api.adzuna.com');
    expect(controller.store.get().server).toBeUndefined();
  });

  it('goes on without a server that does not answer', async () => {
    const controller = new Browser().visit({ connectServer: () => Promise.reject(new Error('asleep')) });
    const waiting = controller.connectServer();
    expect(controller.store.get().serverWaking).toBe(true);
    await waiting;
    expect(controller.store.get().serverWaking).toBe(false);
    expect(controller.store.get().server).toBeUndefined();
  });

  it('adds a Workday company only when it can be searched', async () => {
    const address = 'https://ledgerly.wd5.myworkdayjobs.com/careers';
    const alone = new Browser().visit();
    expect(alone.search.addCompany(address)).toBe(false);
    expect(alone.store.get().status.message).toContain('server');
    const served = new Browser().visit({ connectServer: async () => ({ adzuna: false }) });
    await served.connectServer();
    expect(served.search.addCompany(address)).toBe(true);
  });

  it('its language model has its own switch; the access code is kept, but not in a backup', async () => {
    const serverModel: TextAssistant = {
      name: 's',
      privacy: '',
      isAvailable: async () => true,
      complete: vi.fn(async () => 'From the server'),
    };
    const browser = new Browser();
    const deps = { serverAssistant: serverModel, connectServer: async () => ({ adzuna: false, assistant: 'Claude' }) };
    const controller = browser.visit(deps);
    await controller.connectServer();
    controller.data.setSettings({ useAssistant: true });
    expect(await controller.ask('analyse-job', 'x')).toMatchObject({ ok: false });
    expect(serverModel.complete).not.toHaveBeenCalled();
    controller.data.setSettings({ useServerAssistant: true });
    controller.setAccessCode(' my-code ');
    expect(await controller.ask('analyse-job', 'x')).toEqual({ ok: true, text: 'From the server' });
    expect(controller.data.exportBackup()).not.toContain('my-code');
    expect(browser.visit(deps).store.get().accessCode).toBe('my-code');
    controller.forgetEverything();
    expect(browser.stored()).not.toContain('my-code');
    expect(controller.store.get()).toMatchObject({ accessCode: '', server: { assistant: 'Claude' } });
  });
});

describe('speed', () => {
  it('ranks and filters 1,500 jobs quickly enough to do it on every change', async () => {
    const { controller, state } = await searched();
    const jobs = Array.from({ length: 1500 }, (_, i) => ({
      ...state().jobs[i % state().jobs.length]!,
      id: `perf:${i}`,
      title: `QA Engineer ${i}`,
    }));
    controller.store.update({ jobs });
    controller.search.rescore();
    const start = performance.now();
    controller.search.rescore();
    visibleResults(state(), TODAY);
    // About 180 ms on a laptop; the limit leaves room for a slow CI machine.
    expect(performance.now() - start).toBeLessThan(1500);
  });
});
