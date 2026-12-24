/**
 * Everything the user can do. The UI calls these methods and never talks to the parser, the job boards or storage
 * itself, so the whole flow (CV -> profile -> search -> ranked jobs -> documents -> application) can be tested without
 * a browser. The work is done in one class per topic (app/actions); this class connects them and is the only one the
 * UI knows.
 */
import { askAssistant, type AssistantResult, type AssistantTask, type TextAssistant } from '../ai/assistant';
import { parseProfile } from '../cv/profile-parser';
import { extractText } from '../cv/text-extractor';
import { keyValueCache, type ResponseCache } from '../jobs/cache';
import type { Range } from '../insights/statistics';
import type { HttpClient } from '../jobs/http';
import type { ServerInfo } from '../jobs/relay';
import { Scorer } from '../match/scorer';
import type { BoardId, Job, Profile } from '../model/types';
import type { AskedSkill, JobTarget } from '../resume/requirement';
import type { Resume } from '../resume/resume';
import { MemoryTable, type Table } from '../storage/indexed-db';
import type { ActionContext } from './actions/context';
import { DataActions } from './actions/data-actions';
import { LetterActions } from './actions/letter-actions';
import { RecommendationActions } from './actions/recommendation-actions';
import { RESUME_DRAFT, ResumeActions, targetOf } from './actions/resume-actions';
import { SearchActions } from './actions/search-actions';
import { TrackerActions } from './actions/tracker-actions';
import { CURRENT_CV, DocumentStore, type StoredDocument } from './documents';
import type { ApplicationDatasetId } from '../insights/datasets';
import type { Filters } from './filters';
import type { AppStorage } from './storage';
import { Store, type AppState, type Step } from './store';

export interface ControllerDeps {
  readonly storage: AppStorage;
  /** Network access, without cache and retries (the search adds them). */
  readonly http: HttpClient;
  readonly scorer?: Scorer;
  /** Reads a bundled sample CV by name. */
  readonly loadSample: (name: string) => Promise<string>;
  readonly now?: () => Date;
  /** Where the boards' answers and the user's documents are kept; without them, in the storage and in memory. */
  readonly cache?: ResponseCache;
  readonly documents?: Table<StoredDocument>;
  /** Optional language model for wording. */
  readonly assistant?: TextAssistant;
  /** The same on the app's server; used only when the server offers it and the user switched it on. */
  readonly serverAssistant?: TextAssistant;
  /** Set when the page belongs to a server: asks what it offers. */
  readonly connectServer?: () => Promise<ServerInfo>;
  readonly wait?: (ms: number) => Promise<void>;
}

export function initialState(storage: AppStorage): AppState {
  const profile = storage.load('profile');
  const searchedAt = storage.load('searchedAt');
  const previousFilters = storage.load('previousFilters');
  return {
    step: profile ? 'profile' : 'cv',
    ...(profile ? { profile } : {}),
    ...(searchedAt ? { searchedAt } : {}),
    ...(previousFilters ? { previousFilters } : {}),
    profiles: storage.load('profiles'),
    sources: storage.load('sources'),
    companies: storage.load('companies'),
    status: { kind: 'idle', message: '' },
    jobs: [],
    fresh: new Set(),
    seen: storage.load('seen'),
    results: [],
    outcomes: [],
    filters: storage.load('filters'),
    presets: storage.load('presets'),
    saved: storage.load('saved'),
    dismissed: storage.load('dismissed'),
    feedback: storage.load('feedback'),
    mutedSignals: storage.load('mutedSignals'),
    reports: storage.load('reports'),
    health: storage.load('health'),
    compared: [],
    applications: storage.load('applications'),
    settings: storage.load('settings'),
    documents: [],
    interviewNotes: storage.load('interview'),
    serverWaking: false,
    accessCode: storage.load('accessCode'),
    assistantReady: false,
  };
}

const storageMessage = (error: unknown): string =>
  error instanceof Error && /quota/i.test(`${error.name} ${error.message}`)
    ? 'Your browser\u2019s storage is full, so the last change is only kept until you close the page. Delete old versions in Settings, or save a backup.'
    : 'Your browser did not store the last change. It is kept until you close the page; save a backup in Settings.';

export class Controller {
  readonly store: Store;
  readonly search: SearchActions;
  readonly tracker: TrackerActions;
  readonly resumes: ResumeActions;
  readonly letters: LetterActions;
  readonly data: DataActions;
  readonly recommendations: RecommendationActions;
  private readonly documents: DocumentStore;
  private readonly now: () => Date;

  constructor(private readonly deps: ControllerDeps) {
    const { storage } = deps;
    this.store = new Store(initialState(storage));
    this.now = deps.now ?? (() => new Date());
    const onError = (error: unknown) => this.fail(storageMessage(error));
    storage.onError = onError;
    this.documents = new DocumentStore(
      deps.documents ?? new MemoryTable(),
      () => this.store.get().settings.keepDocuments,
      onError,
    );
    const context: ActionContext = {
      store: this.store,
      storage,
      documents: this.documents,
      now: this.now,
      busy: (message) => this.busy(message),
      fail: (message) => this.fail(message),
      say: (message, undo) => this.store.update({ status: { kind: 'idle', message, ...(undo ? { undo } : {}) } }),
      goTo: (step) => this.goTo(step),
    };
    const settings = () => this.store.get().settings;
    const scorer =
      deps.scorer ??
      new Scorer(
        undefined,
        this.now,
        () => settings().weights,
        () => settings().limits,
      );
    const cache = deps.cache ?? keyValueCache(storage.keyValueStore);
    this.search = new SearchActions(context, deps.http, cache, scorer, deps.wait);
    this.tracker = new TrackerActions(context);
    this.resumes = new ResumeActions(context, (profile) => this.updateProfile(profile));
    this.letters = new LetterActions(context);
    this.data = new DataActions(context, () => this.search.rescore());
    this.recommendations = new RecommendationActions(
      context,
      () => this.search.rescore(),
      (id, on) => this.search.setDismissed(id, on),
      (job) => this.tracker.setStatus(job, 'applied'),
    );
    // Saved jobs are on the page at once, without a new search.
    if (Object.keys(this.store.get().saved).length > 0) this.search.rescore();
  }

  /** Asks the app's server, if there is one, what it offers. The page works meanwhile, and without it. */
  async connectServer(): Promise<void> {
    if (!this.deps.connectServer) return;
    this.store.update({ serverWaking: true });
    const server = await this.deps.connectServer().catch(() => undefined);
    this.store.update({ serverWaking: false, ...(server ? { server } : {}) });
    await this.checkAssistant();
  }

  /** Brings back what an earlier visit left: kept documents, and the last results. */
  async restore(): Promise<void> {
    await this.documents.load();
    const list = this.documents.list();
    const cv = list.find((d) => d.id === CURRENT_CV);
    if (list.length > 0) this.store.update({ documents: list });
    if (cv?.kind === 'cv' && !this.store.get().cvText) this.store.update({ cvText: cv.text });
    if (!this.store.get().resume) this.resumes.openVersion(RESUME_DRAFT, true);
    await this.checkAssistant();
    await this.search.restore();
  }

  // ---- CV and profile ----

  /**
   * CV text (pasted, or read from a file) -> profile, then the profile step; or straight to the resume when the user
   * gave a job description first.
   */
  readCv(text: string): void {
    if (text.trim().length < 30) {
      this.fail('That is too short for a CV: paste the whole text, or choose a file.');
      return;
    }
    const profile = parseProfile(text, this.now());
    this.deps.storage.save('profile', profile);
    this.resumes.reset();
    this.store.update({
      profile,
      cvText: text,
      resume: undefined,
      letter: undefined,
      step: 'profile',
      status: { kind: 'idle', message: '' },
      results: [],
      jobs: [],
      outcomes: [],
      compared: [],
    });
    this.data.keepCv(CURRENT_CV, 'Current CV', text);
    if (Object.keys(this.store.get().saved).length > 0) this.search.rescore();
    const target = this.store.get().pendingTarget;
    if (target && (target.text.trim() || target.title.trim())) this.createResume(target);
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
  updateProfile(changed: Profile): void {
    const profile = DataActions.withoutConfidence(this.store.get().profile, changed);
    this.deps.storage.save('profile', profile);
    this.store.update({ profile });
    if (this.store.get().results.length > 0) this.search.rescore();
  }

  // ---- The actions the UI uses most, under short names ----

  findJobs(options?: { fresh?: boolean }): Promise<void> {
    return this.search.findJobs(options);
  }
  setSources(sources: readonly BoardId[]): void {
    this.search.setSources(sources);
  }
  setFilters(change: Partial<Filters>): void {
    this.search.setFilters(change);
  }
  toggleSaved(job: Job): void {
    this.tracker.toggleSaved(job);
  }
  setPendingTarget(target: JobTarget | undefined): void {
    this.resumes.setPendingTarget(target);
  }
  requestResume(target: JobTarget): void {
    this.resumes.request(target);
  }
  createResumeForJob(job: Job): void {
    this.createResume(targetOf(job));
  }
  createResume(target: JobTarget): void {
    this.resumes.create(target);
  }
  editResume(change: Partial<Omit<Resume, 'sections'>>): void {
    this.resumes.edit(change);
  }
  editResumeSection(index: number, text: string): void {
    this.resumes.editSection(index, text);
  }
  confirmSkill(skill: AskedSkill): void {
    this.resumes.confirmSkill(skill);
  }

  // ---- Optional language model ----

  /** The one the user switched on; the server's goes first. */
  get assistant(): TextAssistant | undefined {
    const { settings, server } = this.store.get();
    if (settings.useServerAssistant && server?.assistant) return this.deps.serverAssistant;
    return settings.useAssistant ? this.deps.assistant : undefined;
  }

  get serverAssistant(): TextAssistant | undefined {
    return this.deps.serverAssistant;
  }

  setAccessCode(code: string): void {
    this.deps.storage.save('accessCode', code.trim());
    this.store.update({ accessCode: code.trim() });
    void this.checkAssistant();
  }

  async checkAssistant(): Promise<void> {
    const ready = !!(await this.assistant?.isAvailable().catch(() => false));
    if (ready !== this.store.get().assistantReady) this.store.update({ assistantReady: ready });
  }

  /** Never used before the user switched it on. */
  async ask(task: AssistantTask, input: string): Promise<AssistantResult> {
    return askAssistant(this.assistant, task, input);
  }

  // ---- Pages and messages ----

  goTo(step: Step): void {
    this.store.update({ step, applicationSet: undefined, status: { kind: 'idle', message: '' } });
  }

  /** Opens the applications behind a dashboard number. */
  openApplications(id: ApplicationDatasetId, range: Range): void {
    this.store.update({
      step: 'tracker',
      applicationSet: { id, range },
      status: { kind: 'idle', message: '' },
    });
  }

  /** Remembers that a report was opened, so the dashboard can say when the next one is due. */
  noteReport(period: string): void {
    const reports = { ...this.store.get().reports, [period]: this.now().toISOString() };
    this.deps.storage.save('reports', reports);
    this.store.update({ reports });
  }

  forgetEverything(): void {
    this.deps.storage.forgetEverything();
    this.resumes.reset();
    void this.search.reset();
    void this.documents.clear();
    const { server, serverWaking } = this.store.get();
    this.store.replace({ ...initialState(this.deps.storage), step: 'cv', serverWaking, ...(server ? { server } : {}) });
  }

  private busy(message: string): void {
    this.store.update({ status: { kind: 'busy', message } });
  }

  private fail(message: string): void {
    this.store.update({ status: { kind: 'error', message } });
  }
}
