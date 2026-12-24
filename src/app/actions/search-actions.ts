/** Searching the boards, ranking what they answer, and choosing what is shown. */
import { MAX_COMPARED } from '../../insights/comparison';
import { cachedClient, NotCachedError, type AnswerInfo, type ResponseCache } from '../../jobs/cache';
import { companyKey, companyName } from '../../jobs/company-catalog';
import type { HttpClient } from '../../jobs/http';
import { buildQuery } from '../../jobs/query-builder';
import { retryingClient } from '../../jobs/retry';
import { search, searchVerdict, type SearchResult, type SourceOutcome } from '../../jobs/search-service';
import { searchPlaces } from '../../jobs/web-search';
import { nextHealth } from '../../jobs/source-health';
import { createSources, isAvailable } from '../../jobs/source-factory';
import { COMPANY_PLATFORMS, CompanyBoardSource, parseCompanyBoard } from '../../jobs/sources/company-boards';
import type { JobSource, SearchQuery } from '../../jobs/sources/source';
import { personalise, STRENGTHS } from '../../recommend/preferences';
import { activeSignals } from './recommendation-actions';
import type { Scorer } from '../../match/scorer';
import type { BoardId, CompanyBoard, Profile } from '../../model/types';
import type { JobDatasetId } from '../../insights/datasets';
import { datasetFilters, DEFAULT_FILTERS, isNarrowed, type Filters } from '../filters';
import type { SeenJobs } from '../storage';
import { keep, newId, type ActionContext } from './context';

const DAY = 86_400_000;
/** Results of an earlier visit are shown again for this long; after that they are likely outdated. */
const RESTORE_FOR = 3 * DAY;
/** How long the app remembers that it has seen a job. */
const SEEN_FOR = 90 * DAY;

/** What the page says when a search has ended. */
function summaryOf(outcomes: readonly SourceOutcome[]): { kind: 'idle' | 'error'; message: string } {
  const failed = outcomes.filter((o) => o.error || o.stale).map((o) => o.name);
  switch (searchVerdict(outcomes)) {
    case 'all-failed':
      return {
        kind: 'error',
        message:
          outcomes.length === 1
            ? `${failed[0]} did not answer. Check your connection and try again.`
            : 'None of the job boards answered. Check your connection and try again.',
      };
    case 'some-failed':
      return { kind: 'idle', message: `${failed.join(', ')} did not answer; showing the other boards.` };
    case 'no-jobs':
      return { kind: 'idle', message: 'The boards answered, but had no jobs for these roles.' };
    case 'found':
      return {
        kind: 'idle',
        message: failed.length ? `${failed.join(', ')} did not answer; showing the jobs from before.` : '',
      };
  }
}

export class SearchActions {
  private http: HttpClient;
  private readonly answers = new Map<string, AnswerInfo>();
  /** The search that is running; a newer one cancels it. */
  private running?: AbortController;

  constructor(
    private readonly context: ActionContext,
    private readonly network: HttpClient,
    private readonly cache: ResponseCache,
    private readonly scorer: Scorer,
    private readonly wait?: (ms: number) => Promise<void>,
  ) {
    this.http = this.createHttp();
  }

  private createHttp(): HttpClient {
    // Each board has its own cache time; responses are matched to their board by host name.
    const ttlByHost = new Map(
      createSources().map((s) => [new URL(s.urls({ terms: ['x'] })[0] ?? 'http://x').host, s.info.cacheMs]),
    );
    const network = retryingClient(this.network, this.wait ? { wait: this.wait } : {});
    return cachedClient(
      network,
      this.cache,
      (url) => ttlByHost.get(new URL(url).host) ?? 3 * 3_600_000,
      () => this.context.now().getTime(),
      { onAnswer: (url, info) => this.answers.set(url, info), rescueMs: RESTORE_FOR },
    );
  }

  private chosenSources(): JobSource[] {
    const { sources, companies } = this.context.store.get();
    return [...createSources(sources), ...companies.map((company) => new CompanyBoardSource(company))];
  }

  private query(profile: Profile): SearchQuery {
    return { ...buildQuery(profile), places: searchPlaces(profile) };
  }

  /** `fresh`: ask every board again, also those that answered a short while ago. */
  async findJobs({ fresh = false } = {}): Promise<void> {
    const { store, storage, now } = this.context;
    const { profile, jobs: before } = store.get();
    if (!profile) return;
    const { server } = store.get();
    const sources = this.chosenSources().filter((source) => isAvailable(source.info, server));
    if (sources.length === 0) {
      this.context.fail('Choose at least one job board.');
      return;
    }
    this.running?.abort();
    const abort = new AbortController();
    this.running = abort;
    const names = sources.map((s) => s.info.name);
    store.update({
      step: 'results',
      outcomes: [],
      search: { answered: 0, total: sources.length, waiting: names },
      status: { kind: 'busy', message: `Searching ${sources.length} job boards ...` },
    });

    const show = (answered: number, soFar: SearchResult) => {
      const done = new Set(soFar.outcomes.map((o) => o.name));
      const waiting = sources.filter((s) => !done.has(s.info.name));
      // Jobs of an earlier search stay on the page until their board has answered.
      const pending = new Set(waiting.map((s) => s.info.id));
      const kept = before.filter((job) => pending.has(job.source) && !soFar.jobs.some((j) => j.id === job.id));
      store.update({
        jobs: [...soFar.jobs, ...kept],
        outcomes: soFar.outcomes,
        search: { answered, total: sources.length, waiting: waiting.map((s) => s.info.name) },
        status: { kind: 'busy', message: `Searching: ${answered} of ${sources.length} job boards answered ...` },
      });
      this.rescore();
    };
    const result = await search(sources, this.query(profile), this.http, show, {
      now,
      answerInfo: (url) => this.answers.get(url),
      signal: abort.signal,
      fresh,
    });
    if (abort.signal.aborted) return;

    const searchedAt = now().toISOString();
    const { seen, fresh: found } = this.remember(result, searchedAt);
    storage.save('searchedAt', searchedAt);
    storage.save('seen', seen);
    keep(this.context, 'health', nextHealth(store.get().health, result.outcomes, now()));
    store.update({
      jobs: result.jobs,
      outcomes: result.outcomes,
      search: undefined,
      searchedAt,
      seen,
      fresh: found,
      status: summaryOf(result.outcomes),
    });
    this.rescore();
  }

  cancel(): void {
    if (!this.context.store.get().search) return;
    this.running?.abort();
    this.context.store.update({ search: undefined });
    this.context.say('Search stopped. Showing what was found until then.');
  }

  /** Notes when each job was first seen. In the very first search nothing is "new". */
  private remember({ jobs }: SearchResult, at: string): { seen: SeenJobs; fresh: ReadonlySet<string> } {
    const { seen, searchedAt } = this.context.store.get();
    const oldest = new Date(Date.parse(at) - SEEN_FOR).toISOString();
    const kept = Object.entries(seen).filter(([, first]) => first >= oldest);
    const unseen = jobs.filter((job) => !(job.id in seen)).map((job) => job.id);
    return {
      seen: Object.fromEntries([...kept, ...unseen.map((id) => [id, at] as const)]),
      fresh: new Set(searchedAt ? unseen : []),
    };
  }

  /** After a reload: shows the last results again from the kept answers, without asking any board. */
  async restore(): Promise<void> {
    const { store, now } = this.context;
    const { profile, searchedAt, jobs } = store.get();
    if (!profile || !searchedAt || jobs.length > 0) return;
    const kept = cachedClient(
      async () => {
        throw new NotCachedError();
      },
      this.cache,
      () => RESTORE_FOR,
      () => now().getTime(),
      { onAnswer: (url, info) => this.answers.set(url, info) },
    );
    const result = await search(this.chosenSources(), this.query(profile), kept, undefined, {
      now,
      answerInfo: (url) => this.answers.get(url),
    });
    // The user may have started a search in the meantime.
    if (result.jobs.length === 0 || store.get().search || store.get().jobs.length > 0) return;
    // The same jobs are "new" as before the reload: those first seen in the last search, unless it was the only one.
    const { seen } = store.get();
    const first = Object.values(seen).every((at) => at === searchedAt);
    const fresh = new Set(first ? [] : Object.keys(seen).filter((id) => seen[id] === searchedAt));
    store.update({ jobs: result.jobs, fresh, outcomes: result.outcomes.filter((o) => !o.error) });
    this.rescore();
  }

  rescore(): void {
    const { profile, jobs, saved } = this.context.store.get();
    if (!profile) return;
    // Saved jobs stay visible in "Saved" even when a new search no longer returns them.
    const ids = new Set(jobs.map((job) => job.id));
    const all = [...jobs, ...Object.values(saved).filter((job) => !ids.has(job.id))];
    const known = new Set(all.map((job) => job.id));
    const { compared, settings } = this.context.store.get();
    const scored = this.scorer.scoreAll(all, profile);
    this.context.store.update({
      results: personalise(scored, activeSignals(this.context.store.get()), STRENGTHS[settings.preferenceStrength]),
      ...(compared.every((id) => known.has(id)) ? {} : { compared: compared.filter((id) => known.has(id)) }),
    });
  }

  setSources(sources: readonly BoardId[]): void {
    keep(this.context, 'sources', [...sources]);
  }

  setCompanies(companies: readonly CompanyBoard[]): void {
    keep(this.context, 'companies', [...companies]);
  }

  /** Adds a company by the address of its career page. */
  addCompany(address: string): boolean {
    const board = parseCompanyBoard(address);
    if (!board) {
      this.context.fail(
        'That address is not on Greenhouse, Ashby, Lever, Recruitee, Workable, SmartRecruiters or Workday. Other career pages cannot be searched.',
      );
      return false;
    }
    const platform = COMPANY_PLATFORMS[board.platform];
    if (!isAvailable(platform, this.context.store.get().server)) {
      this.context.fail(
        `${platform.name} pages can only be searched through the app\u2019s server, which is not connected.`,
      );
      return false;
    }
    const { companies } = this.context.store.get();
    if (!companies.some((c) => companyKey(c) === companyKey(board))) this.setCompanies([...companies, board]);
    this.context.say(`${companyName(board)} is part of the next search.`);
    return true;
  }

  setFilters(change: Partial<Filters>): void {
    keep(this.context, 'filters', { ...this.context.store.get().filters, ...change });
  }

  clearFilters(): void {
    const { sort, savedOnly } = this.context.store.get().filters;
    this.remindOfFilters();
    keep(this.context, 'filters', { ...DEFAULT_FILTERS, sort, savedOnly });
  }

  /** Shows exactly the jobs of a dashboard number. The search that was on the page can be brought back. */
  openDataset(id: JobDatasetId, change: Partial<Filters> = {}): void {
    const { sort } = this.context.store.get().filters;
    this.remindOfFilters();
    keep(this.context, 'filters', datasetFilters(id, { sort, ...change }));
    this.context.goTo('results');
  }

  /** Back to the filters from before `openDataset` or `clearFilters`. */
  restoreFilters(): void {
    const { previousFilters, filters } = this.context.store.get();
    if (!previousFilters) return;
    keep(this.context, 'filters', { ...previousFilters, sort: filters.sort });
    keep(this.context, 'previousFilters', undefined);
  }

  /** From one dashboard number to the next the search before both stays the one to go back to. */
  private remindOfFilters(): void {
    const { filters } = this.context.store.get();
    if (filters.dataset) return;
    keep(this.context, 'previousFilters', isNarrowed(filters) || filters.savedOnly ? filters : undefined);
  }

  savePreset(name: string): void {
    const { presets, filters } = this.context.store.get();
    if (!name.trim()) return;
    const others = presets.filter((p) => p.name.toLowerCase() !== name.trim().toLowerCase());
    keep(this.context, 'presets', [...others, { id: newId(this.context.now()), name: name.trim(), filters }]);
    this.context.say(`Saved as "${name.trim()}". You find it below the filters.`);
  }

  usePreset(id: string): void {
    const preset = this.context.store.get().presets.find((p) => p.id === id);
    if (preset) keep(this.context, 'filters', preset.filters);
  }

  removePreset(id: string): void {
    keep(
      this.context,
      'presets',
      this.context.store.get().presets.filter((p) => p.id !== id),
    );
  }

  /** "Not interested": the job leaves the list and can be brought back. */
  setDismissed(jobId: string, on: boolean): void {
    const rest = this.context.store.get().dismissed.filter((id) => id !== jobId);
    keep(this.context, 'dismissed', on ? [...rest, jobId] : rest);
    const job = this.context.store.get().results.find((r) => r.job.id === jobId)?.job;
    if (job && on) this.context.say(`"${job.title}" is hidden.`, () => this.setDismissed(jobId, false));
    if (job && !on) this.context.say(`"${job.title}" is back in the list.`);
  }

  /** Puts a job into the comparison, or takes it out. */
  setCompared(jobId: string, on: boolean): void {
    const { store } = this.context;
    const rest = store.get().compared.filter((id) => id !== jobId);
    if (on && rest.length >= MAX_COMPARED) {
      this.context.fail(`You can compare ${MAX_COMPARED} jobs at a time. Take one out first.`);
      return;
    }
    store.update({ compared: on ? [...rest, jobId] : rest });
  }

  clearCompared(): void {
    this.context.store.update({ compared: [] });
  }

  /** Forgets the kept answers of the boards. */
  async reset(): Promise<void> {
    this.running?.abort();
    this.answers.clear();
    this.http = this.createHttp();
    await this.cache.clear().catch(() => undefined);
  }
}
