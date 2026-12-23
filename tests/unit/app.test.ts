import { describe, expect, it, vi } from 'vitest';
import { Controller } from '../../src/app/controller';
import { AppStorage } from '../../src/app/storage';
import { DEFAULT_FILTERS, visibleResults, type AppState } from '../../src/app/store';
import { MemoryStore } from '../../src/jobs/cache';
import { SOURCE_IDS } from '../../src/jobs/source-factory';
import type { HttpClient } from '../../src/jobs/http';
import { fixtureForUrl, sampleCv } from '../builders/fixtures';
import { TODAY } from '../builders/job-builder';

const fixtureHttp: HttpClient = async (url) => fixtureForUrl(url);

function setup(http: HttpClient = fixtureHttp, store = new MemoryStore()) {
  const storage = new AppStorage(store);
  const controller = new Controller({
    storage,
    http,
    now: () => TODAY,
    loadSample: async (name) => sampleCv(name as 'nurse'),
  });
  return { controller, storage, store };
}

const titles = (state: AppState) => visibleResults(state).map((r) => r.job.title);

describe('controller: CV -> profile -> jobs', () => {
  it('software tester in India: QA jobs open to India first; US-only and on-site-in-Germany hidden', async () => {
    const { controller } = setup();
    await controller.readSample('software-tester');
    expect(controller.store.get()).toMatchObject({ step: 'profile', profile: { countryCode: 'IN' } });

    await controller.findJobs();
    const state = controller.store.get();
    expect(state.step).toBe('results');
    expect(titles(state).slice(0, 2)).toEqual(['Senior QA Automation Engineer', 'QA Engineer']);
    const blocked = state.results.filter((r) => r.blocked).map((r) => r.job.title);
    expect(blocked).toEqual(expect.arrayContaining(['Test Automation Engineer (Cypress)', 'QA Engineer (m/f/d)']));
    expect(titles(state)).not.toContain('Test Automation Engineer (Cypress)');
  });

  it('nurse in Denmark: the nursing job open to Europe ranks first, the US-only one is not open', async () => {
    const { controller } = setup();
    await controller.readSample('nurse');
    await controller.findJobs();
    const state = controller.store.get();
    expect(titles(state)[0]).toBe('Clinical Nurse Educator');
    expect(state.results.find((r) => r.job.title === 'Registered Nurse - Telehealth')?.blocked).toBe(true);
  });

  it('marketing manager in Berlin: German-language posting is marked; editing the profile re-scores at once', async () => {
    const { controller } = setup();
    await controller.readSample('marketing-manager');
    await controller.findJobs();
    const german = () =>
      controller.store.get().results.find((r) => r.job.title === 'Digital Marketing Manager (m/w/d)');
    const before = german();
    expect(before?.reasons[0]).toEqual({ kind: 'warning', text: 'The posting is written in German' });

    const profile = controller.store.get().profile;
    if (!profile) throw new Error('no profile');
    controller.updateProfile({
      ...profile,
      languages: profile.languages.map((l) => (l.name === 'German' ? { ...l, level: 'C1' as const } : l)),
    });
    expect(german()?.score).toBeGreaterThan(before?.score ?? 100);
    expect(german()?.reasons.some((r) => r.kind === 'warning')).toBe(false);
  });

  it('reports a board that fails and still shows the others', async () => {
    const { controller } = setup(async (url) => {
      if (url.includes('jobicy')) throw new Error('timeout');
      return fixtureHttp(url);
    });
    await controller.readSample('software-tester');
    await controller.findJobs();
    const state = controller.store.get();
    expect(state.status).toEqual({ kind: 'idle', message: 'Jobicy did not answer; showing the other boards.' });
    expect(state.results.length).toBe(21);
  });

  it('error status when every board fails', async () => {
    const { controller } = setup(async () => {
      throw new Error('offline');
    });
    await controller.readSample('nurse');
    await controller.findJobs();
    expect(controller.store.get().status.kind).toBe('error');
  });

  it('uses the cache: a second search makes no new requests', async () => {
    const http = vi.fn(fixtureHttp);
    const { controller } = setup(http);
    await controller.readSample('nurse');
    await controller.findJobs();
    const calls = http.mock.calls.length;
    await controller.findJobs();
    expect(http.mock.calls.length).toBe(calls);
  });

  it('refuses a too-short CV and a search without boards', async () => {
    const { controller } = setup();
    controller.readCv('hello');
    expect(controller.store.get().status).toMatchObject({ kind: 'error' });
    await controller.readSample('nurse');
    controller.setSources([]);
    await controller.findJobs();
    expect(controller.store.get().status.message).toBe('Choose at least one job board.');
  });

  it('a sample that cannot be loaded is an error message, not a crash', async () => {
    const storage = new AppStorage(new MemoryStore());
    const controller = new Controller({
      storage,
      http: fixtureHttp,
      loadSample: async () => {
        throw new Error('HTTP 404');
      },
    });
    await controller.readSample('missing');
    expect(controller.store.get().status.message).toBe('Could not load the sample: HTTP 404');
  });

  it('reads a CV file (text) and reports an unsupported one', async () => {
    const { controller } = setup();
    await controller.readCvFile(new File([sampleCv('nurse')], 'cv.txt'));
    expect(controller.store.get().profile?.titles[0]).toBe('Registered Nurse');
    await controller.readCvFile(new File(['x'], 'cv.exe'));
    expect(controller.store.get().status.message).toBe('"cv.exe" is not a PDF, Word (.docx) or text file');
  });
});

describe('saved jobs, filters, storage', () => {
  it('saves jobs across visits and keeps them in "Saved" after a new search', async () => {
    const store = new MemoryStore();
    const first = setup(fixtureHttp, store).controller;
    await first.readSample('software-tester');
    await first.findJobs();
    const job = first.store.get().results[0]?.job;
    if (!job) throw new Error('no job');
    first.toggleSaved(job);

    const second = setup(async () => ({ jobs: [] }), store).controller;
    expect(second.store.get()).toMatchObject({ step: 'profile', saved: { [job.id]: job } });
    second.setSources(['remotive']);
    await second.findJobs();
    second.setFilters({ savedOnly: true });
    expect(visibleResults(second.store.get()).map((r) => r.job.id)).toEqual([job.id]);
    second.toggleSaved(job);
    expect(second.store.get().saved).toEqual({});
  });

  it('filters by score, remote, text and sorts by date', async () => {
    const { controller } = setup();
    await controller.readSample('marketing-manager');
    await controller.findJobs();
    controller.setFilters({ minScore: 0, showBlocked: true });
    const all = visibleResults(controller.store.get()).length;
    controller.setFilters({ remoteOnly: true });
    expect(visibleResults(controller.store.get()).every((r) => r.job.remote)).toBe(true);
    controller.setFilters({ remoteOnly: false, text: 'berlin' });
    expect(titles(controller.store.get())).toEqual(['Digital Marketing Manager (m/w/d)']);
    controller.setFilters({ text: '', sort: 'newest' });
    const dates = visibleResults(controller.store.get()).map((r) => r.job.postedAt ?? '');
    expect(dates).toEqual([...dates].sort().reverse());
    expect(dates.length).toBe(all);
  });

  it('hides excluded jobs whatever the filters', async () => {
    const { controller } = setup();
    await controller.readSample('marketing-manager');
    const profile = controller.store.get().profile;
    if (!profile) throw new Error('no profile');
    controller.updateProfile({ ...profile, excludeWords: ['HubSpot'] });
    await controller.findJobs();
    controller.setFilters({ ...DEFAULT_FILTERS, minScore: 0, showBlocked: true });
    expect(titles(controller.store.get())).not.toContain('Content Marketing Manager');
  });

  it('forgetting everything removes profile, saved jobs, board choice and cache', async () => {
    const { controller, store } = setup();
    await controller.readSample('nurse');
    await controller.findJobs();
    controller.toggleSaved(controller.store.get().results[0]!.job);
    controller.setSources(['remotive']);
    expect(store.length).toBeGreaterThan(0);
    controller.forgetEverything();
    expect(store.length).toBe(0);
    expect(controller.store.get()).toMatchObject({ step: 'cv', saved: {}, results: [] });
    expect(controller.store.get().profile).toBeUndefined();
  });

  it('ignores stored data it cannot read', () => {
    const store = new MemoryStore();
    store.setItem('cvjse:v1:profile', '{"titles":"not a list"}');
    store.setItem('cvjse:v1:saved', '[1,2]');
    store.setItem('cvjse:v1:sources', '["monster"]');
    const storage = new AppStorage(store);
    expect(storage.loadProfile()).toBeUndefined();
    expect(storage.loadSaved()).toEqual({});
    expect(storage.loadSources()).toEqual(SOURCE_IDS);
  });

  it('every page can be opened without a profile, and a search then does nothing', () => {
    const { controller } = setup();
    controller.goTo('results');
    expect(controller.store.get().step).toBe('results');
    void controller.findJobs();
    expect(controller.store.get().search).toBeUndefined();
  });

  it('store listeners get the old and new state, and can unsubscribe', () => {
    const { controller } = setup();
    const seen: string[] = [];
    const stop = controller.store.subscribe((s, p) => seen.push(`${p.filters.minScore}->${s.filters.minScore}`));
    controller.setFilters({ minScore: 50 });
    stop();
    controller.setFilters({ minScore: 60 });
    expect(seen).toEqual(['30->50']);
  });
});

describe('resume for a job', () => {
  const withJobs = async () => {
    const all = setup();
    await all.controller.readSample('software-tester');
    await all.controller.findJobs();
    return all;
  };
  const skills = (state: AppState) => state.resume?.resume.sections.find((s) => s.kind === 'skills')?.lines[0]?.text;

  it('writes one for a posting; the CV text is never stored', async () => {
    const { controller, store } = await withJobs();
    controller.createResumeForJob(controller.store.get().results[0]!.job);
    const state = controller.store.get();
    expect(state).toMatchObject({
      step: 'resume',
      resume: { target: { title: 'Senior QA Automation Engineer' }, revision: 1 },
    });
    const stored = Array.from({ length: store.length }, (_, i) => store.getItem(store.key(i) ?? '')).join();
    expect(stored).not.toContain('Northwind');
  });

  it('edits keep the revision; a confirmed skill joins the resume and the profile once', async () => {
    const { controller } = await withJobs();
    controller.createResume({ title: 'QA', company: '', text: 'Salesforce and Java' });
    controller.editResume({ headline: 'Tester' });
    controller.editResumeSection(0, '- New summary');
    expect(controller.store.get().resume).toMatchObject({
      revision: 1,
      resume: { headline: 'Tester', sections: [{ lines: [{ kind: 'bullet', text: 'New summary' }] }, {}, {}, {}, {}] },
    });
    const skill = controller.store.get().resume!.requirement.skills.find((s) => s.label === 'Salesforce')!;
    controller.confirmSkill(skill);
    controller.confirmSkill(skill);
    const state = controller.store.get();
    expect(skills(state)).toContain('Salesforce');
    expect(state.resume?.resume.headline).toBe('Tester');
    expect(state.profile?.skills.filter((s) => s.name === 'CRM')).toEqual([
      { name: 'CRM', core: false, source: 'user' },
    ]);
  });

  it('confirming a skill makes a skills section when there is none', () => {
    const { controller } = setup();
    controller.readCv('Jo Roe\nBaker\nI bake bread every day in a small town.');
    controller.createResume({ title: 'Baker', company: '', text: 'Salesforce' });
    controller.confirmSkill({ name: 'CRM', label: 'Salesforce' });
    expect(skills(controller.store.get())).toBe('Salesforce');
  });

  it('needs a description, a profile, and (after a reload) the CV again', async () => {
    const { controller, storage } = await withJobs();
    controller.createResume({ title: ' ', company: '', text: '' });
    expect(controller.store.get()).toMatchObject({
      step: 'results',
      status: { message: 'Paste the job description first.' },
    });
    const reloaded = new Controller({ storage, http: fixtureHttp, loadSample: async () => '' });
    reloaded.createResume({ title: 'QA', company: '', text: 'Java' });
    expect(reloaded.store.get()).toMatchObject({ step: 'resume' });
    expect(reloaded.store.get().resume).toBeUndefined();
    const empty = setup().controller;
    empty.createResume({ title: 'QA', company: '', text: 'Java' });
    empty.confirmSkill({ name: 'Java', label: 'Java' });
    empty.editResume({ name: 'x' });
    expect(empty.store.get()).toMatchObject({ step: 'cv' });
  });

  it('another CV and "Forget everything" drop the draft', async () => {
    const { controller } = await withJobs();
    controller.createResume({ title: 'QA', company: '', text: 'Java' });
    await controller.readSample('nurse');
    expect(controller.store.get().resume).toBeUndefined();
    controller.createResume({ title: 'Nurse', company: '', text: 'Wound care' });
    controller.forgetEverything();
    expect(controller.store.get().resume).toBeUndefined();
    expect(controller.store.get().cvText).toBeUndefined();
  });

  it('a description given before the CV: reading the CV writes the resume, once', () => {
    const { controller } = setup();
    controller.requestResume({ title: '', company: '', text: 'Senior Nurse\nWound care and patient care.' });
    expect(controller.store.get()).toMatchObject({
      step: 'cv',
      status: { kind: 'idle', message: expect.stringContaining('choose your CV') },
    });
    controller.readCv(sampleCv('nurse'));
    expect(controller.store.get()).toMatchObject({ step: 'resume', resume: { target: { title: 'Senior Nurse' } } });
    expect(controller.store.get().pendingTarget).toBeUndefined();
    controller.readCv(sampleCv('nurse'));
    expect(controller.store.get()).toMatchObject({ step: 'profile' });
  });

  it('a description given when the CV is known: at once; an empty one is refused', async () => {
    const { controller } = setup();
    await controller.readSample('nurse');
    controller.requestResume({ title: '', company: '', text: '  ' });
    expect(controller.store.get().status.message).toBe('Paste the job description first.');
    controller.requestResume({ title: '', company: '', text: 'Patient care' });
    expect(controller.store.get()).toMatchObject({ step: 'resume', resume: { target: { title: '' } } });
  });

  it('after a reload the chosen job is kept until the CV is there again', async () => {
    const { controller, storage } = await withJobs();
    const job = controller.store.get().results[0]!.job;
    const reloaded = new Controller({ storage, http: fixtureHttp, loadSample: async () => '' });
    reloaded.createResumeForJob(job);
    expect(reloaded.store.get()).toMatchObject({ step: 'resume', pendingTarget: { title: job.title } });
    reloaded.readCv(sampleCv('software-tester'));
    expect(reloaded.store.get()).toMatchObject({
      step: 'resume',
      resume: { target: { title: job.title, company: job.company } },
    });
  });
});
