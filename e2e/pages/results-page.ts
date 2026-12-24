import type { Locator, Page } from '@playwright/test';

/** Hides this one job; "Not interested in this company" is feedback on more than one. */
export const HIDE = /^Not interested in (?!this company$)/;

/** One job card in the results. */
export class JobCard {
  readonly score: Locator;
  readonly verdict: Locator;
  readonly title: Locator;
  readonly reasons: Locator;
  readonly matchedSkills: Locator;
  readonly missingSkills: Locator;
  readonly saveButton: Locator;
  readonly viewLink: Locator;
  readonly resumeButton: Locator;
  readonly description: Locator;
  readonly why: Locator;
  readonly badges: Locator;
  readonly status: Locator;

  constructor(readonly root: Locator) {
    this.score = root.locator('.score .number');
    this.verdict = root.locator('.score .verdict');
    this.title = root.getByRole('heading', { level: 3 });
    this.reasons = root.locator('.reasons li');
    this.matchedSkills = root.locator('.tag.have');
    this.missingSkills = root.locator('.tag.lack');
    this.saveButton = root.getByRole('button', { name: /^Save/ });
    this.resumeButton = root.getByRole('button', { name: /^Create resume for / });
    this.description = root.locator('details[data-part="text"]');
    this.why = root.locator('details[data-part="why"]');
    this.badges = root.locator('.badge');
    this.status = root.getByLabel(/^Application status of /);
    this.viewLink = root.getByRole('link', { name: /^View on / });
  }

  /** Opens "More" and presses one of its actions. */
  async choose(action: RegExp): Promise<void> {
    await this.root.getByRole('button', { name: /^More actions for / }).click();
    await this.root.getByRole('button', { name: action }).click();
  }

  async writeLetter(): Promise<void> {
    await this.choose(/^Write cover letter for /);
  }

  async dismiss(): Promise<void> {
    await this.choose(HIDE);
  }

  async scoreValue(): Promise<number> {
    return Number(await this.score.textContent());
  }
}

/** Page object for Discover Jobs: the search, ranked jobs and filters. */
export class ResultsPage {
  readonly root: Locator;
  readonly count: Locator;
  readonly jobs: Locator;
  readonly sourceErrors: Locator;
  readonly empty: Locator;
  readonly boardCounts: Locator;
  readonly webSearch: Locator;
  readonly showMore: Locator;
  readonly moreFilters: Locator;
  readonly chips: Locator;

  constructor(private readonly page: Page) {
    this.root = page.getByTestId('results-step');
    this.count = page.getByTestId('result-count');
    this.jobs = page.getByTestId('job');
    this.sourceErrors = page.getByTestId('source-error');
    this.empty = page.getByTestId('empty');
    this.boardCounts = page.getByTestId('board-counts').getByRole('listitem');
    this.moreFilters = page.getByTestId('more-filters');
    this.chips = page.getByTestId('filter-chips').locator('.chip');
    this.webSearch = page.getByTestId('web-search');
    this.showMore = this.root.getByRole('button', { name: /^Show more/ });
  }

  /** Every board has answered. */
  async searchFinished(): Promise<void> {
    await this.jobs.first().waitFor();
    await this.page.getByTestId('stop-search').waitFor({ state: 'detached' });
  }

  job(index: number): JobCard {
    return new JobCard(this.jobs.nth(index));
  }

  jobTitled(title: string): JobCard {
    return new JobCard(this.jobs.filter({ has: this.page.getByRole('heading', { name: title, exact: true }) }));
  }

  async titles(): Promise<string[]> {
    return this.jobs.locator('h3').allTextContents();
  }

  async setMinScore(value: number): Promise<void> {
    await this.page.locator('#min-score').fill(String(value));
  }

  async check(name: 'Remote only' | 'Also ineligible jobs' | RegExp, on = true): Promise<void> {
    await this.root.getByRole('checkbox', { name }).setChecked(on);
  }

  async filterText(text: string): Promise<void> {
    await this.root.getByRole('searchbox').fill(text);
  }

  async sortBy(label: 'Best match' | 'Newest' | 'Salary' | 'Skill coverage' | 'Location'): Promise<void> {
    await this.root.getByLabel('Sort').selectOption({ label });
  }

  async closeFilters(): Promise<void> {
    await this.page.getByTestId('close-filters').click();
  }

  /** Opens the drawer with all filters when needed and returns the field with this label. */
  async filter(label: string): Promise<Locator> {
    if (!(await this.moreFilters.isVisible())) await this.page.getByTestId('open-filters').click();
    return this.moreFilters.getByLabel(label, { exact: true });
  }

  async removeFilter(text: string): Promise<void> {
    await this.root.getByRole('button', { name: `Remove filter ${text}` }).click();
  }

  async editProfile(): Promise<void> {
    await this.root.getByRole('button', { name: 'Edit profile' }).click();
  }
}
