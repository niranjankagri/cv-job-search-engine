/**
 * Everything the user can do, as methods. The UI calls these and never talks to the parser, the job boards or
 * storage itself, so the whole flow (CV -> profile -> search -> ranked jobs) can be tested without a browser.
 */
import { parseProfile } from '../cv/profile-parser';
import { extractText } from '../cv/text-extractor';
import { cachedClient } from '../jobs/cache';
import type { HttpClient } from '../jobs/http';
import { buildQuery } from '../jobs/query-builder';
import { search } from '../jobs/search-service';
import { createSources, sourceInfo } from '../jobs/source-factory';
import { Scorer } from '../match/scorer';
import type { Job, Profile, SourceId } from '../model/types';
import type { AskedSkill, JobTarget } from '../resume/requirement';
import { textToLines, type Resume, type ResumeSection } from '../resume/resume';
import { tailorResume } from '../resume/tailor';
import type { AppStorage } from './storage';
import { DEFAULT_FILTERS, Store, type AppState, type Filters } from './store';

export interface ControllerDeps {
  readonly storage: AppStorage;
  /** Network access, without cache (the controller adds the cache). */
  readonly http: HttpClient;
  readonly scorer?: Scorer;
  /** Reads a bundled sample CV by name. */
  readonly loadSample: (name: string) => Promise<string>;
  readonly now?: () => Date;
}

export function initialState(storage: AppStorage): AppState {
  const profile = storage.loadProfile();
  return {
    step: profile ? 'profile' : 'cv',
    ...(profile ? { profile } : {}),
    sources: storage.loadSources(),
    status: { kind: 'idle', message: '' },
    jobs: [],
    results: [],
    outcomes: [],
    filters: DEFAULT_FILTERS,
    saved: storage.loadSaved(),
  };
}

export class Controller {
  readonly store: Store;
  private readonly scorer: Scorer;
  private readonly http: HttpClient;
  private readonly now: () => Date;

  constructor(private readonly deps: ControllerDeps) {
    this.store = new Store(initialState(deps.storage));
    this.now = deps.now ?? (() => new Date());
    this.scorer = deps.scorer ?? new Scorer(undefined, this.now);
    // Each board has its own cache time; responses are matched to their board by host name.
    const ttlByHost = new Map(
      createSources().map((s) => [new URL(s.urls({ terms: ['x'] })[0] ?? 'http://x').host, s.info.cacheMs]),
    );
    const ttl = (url: string) => ttlByHost.get(new URL(url).host) ?? 3_600_000;
    this.http = cachedClient(deps.http, deps.storage.keyValueStore, ttl);
  }

  /** CV text (pasted, or read from a file) -> profile, then the profile step. */
  readCv(text: string): void {
    if (text.trim().length < 30) {
      this.fail('That is too short for a CV: paste the whole text, or choose a file.');
      return;
    }
    const profile = parseProfile(text, this.now());
    this.deps.storage.saveProfile(profile);
    this.store.update({
      profile,
      cvText: text,
      resume: undefined,
      step: 'profile',
      status: { kind: 'idle', message: '' },
      results: [],
      jobs: [],
    });
  }

  async readCvFile(file: File): Promise<void> {
    this.busy(`Reading ${file.name} ...`);
    try {
      this.readCv(await extractText(file));
    } catch (error) {
      this.fail(error instanceof Error ? error.message : String(error));
    }
  }

  async readSample(name: string): Promise<void> {
    this.busy('Loading the sample CV ...');
    try {
      this.readCv(await this.deps.loadSample(name));
    } catch (error) {
      this.fail(`Could not load the sample: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /** The user edited the profile. Results on screen are re-scored at once (no new search). */
  updateProfile(profile: Profile): void {
    this.deps.storage.saveProfile(profile);
    this.store.update({ profile });
    if (this.store.get().jobs.length > 0) this.rescore();
  }

  setSources(sources: readonly SourceId[]): void {
    this.deps.storage.saveSources(sources);
    this.store.update({ sources });
  }

  async findJobs(): Promise<void> {
    const { profile, sources } = this.store.get();
    if (!profile) return;
    if (sources.length === 0) {
      this.fail('Choose at least one job board.');
      return;
    }
    this.busy(`Searching ${sources.map((id) => sourceInfo(id).name).join(', ')} ...`);
    const result = await search(createSources(sources), buildQuery(profile), this.http);
    this.store.update({ jobs: result.jobs, outcomes: result.outcomes, step: 'results' });
    this.rescore();
    const failed = result.outcomes.filter((o) => o.error);
    const message = failed.length
      ? `${failed.map((o) => o.name).join(', ')} did not answer; showing the other boards.`
      : '';
    this.store.update({ status: { kind: failed.length === result.outcomes.length ? 'error' : 'idle', message } });
  }

  rescore(): void {
    const { profile, jobs, saved } = this.store.get();
    if (!profile) return;
    // Saved jobs stay visible in "Saved" even when a new search no longer returns them.
    const all = [...jobs, ...Object.values(saved).filter((job) => !jobs.some((j) => j.id === job.id))];
    this.store.update({ results: this.scorer.scoreAll(all, profile) });
  }

  toggleSaved(job: Job): void {
    const saved = { ...this.store.get().saved };
    if (saved[job.id]) delete saved[job.id];
    else saved[job.id] = job;
    this.deps.storage.saveSaved(saved);
    this.store.update({ saved });
  }

  setFilters(change: Partial<Filters>): void {
    this.store.update((state) => ({ filters: { ...state.filters, ...change } }));
  }

  /** Resume for a posting from the results. */
  createResumeForJob(job: Job): void {
    this.createResume({ title: job.title, company: job.company, text: [job.tags.join(', '), job.description].join('\n') });
  }

  /** Resume for any job: the CV rebuilt around what `target` asks for. Replaces the current draft. */
  createResume(target: JobTarget): void {
    const { profile, cvText, resume } = this.store.get();
    if (!profile) return;
    if (!cvText) {
      // After a reload the profile is still here but the CV is not: the resume step explains that.
      this.goTo('resume');
      return;
    }
    if (!target.text.trim() && !target.title.trim()) {
      this.fail('Paste the job description first.');
      return;
    }
    this.store.update({
      resume: { target, ...tailorResume(cvText, profile, target), revision: (resume?.revision ?? 0) + 1 },
      step: 'resume',
      status: { kind: 'idle', message: '' },
    });
  }

  editResume(change: Partial<Omit<Resume, 'sections'>>): void {
    this.changeDraft((resume) => ({ ...resume, ...change }));
  }

  editResumeSection(index: number, text: string): void {
    this.changeDraft((resume) => ({
      ...resume,
      sections: resume.sections.map((s, i) => (i === index ? { ...s, lines: textToLines(text, s.lines) } : s)),
    }));
  }

  /** The user says they do have a skill the job asks for: it joins the profile and the resume's skills. */
  confirmSkill({ name, label }: AskedSkill): void {
    const { profile, resume } = this.store.get();
    if (!profile || !resume) return;
    if (!profile.skills.some((s) => s.name.toLowerCase() === name.toLowerCase())) {
      this.updateProfile({ ...profile, skills: [...profile.skills, { name, core: false, source: 'user' }] });
    }
    this.changeDraft((current) => {
      const index = current.sections.findIndex((s) => s.kind === 'skills');
      const section: ResumeSection = current.sections[index] ?? { kind: 'skills', heading: 'Skills', lines: [] };
      const [first, ...rest] = section.lines;
      const text = first ? `${first.text}, ${label}` : label;
      const changed: ResumeSection = { ...section, lines: [{ kind: first?.kind ?? 'text', text }, ...rest] };
      if (index < 0) return { ...current, sections: [changed, ...current.sections] };
      return { ...current, sections: current.sections.map((s, i) => (i === index ? changed : s)) };
    }, true);
  }

  private changeDraft(change: (resume: Resume) => Resume, rebuildEditor = false): void {
    const draft = this.store.get().resume;
    if (!draft) return;
    const revision = draft.revision + (rebuildEditor ? 1 : 0);
    this.store.update({ resume: { ...draft, resume: change(draft.resume), revision } });
  }

  goTo(step: AppState['step']): void {
    if (step !== 'cv' && !this.store.get().profile) return;
    this.store.update({ step, status: { kind: 'idle', message: '' } });
  }

  forgetEverything(): void {
    this.deps.storage.forgetEverything();
    this.store.replace({ ...initialState(this.deps.storage), step: 'cv' });
  }

  private busy(message: string): void {
    this.store.update({ status: { kind: 'busy', message } });
  }

  private fail(message: string): void {
    this.store.update({ status: { kind: 'error', message } });
  }
}
