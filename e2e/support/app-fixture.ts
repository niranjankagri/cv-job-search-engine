/**
 * Test fixture: a page whose job boards answer from tests/fixtures/api, a fixed clock (22 Dec 2026, so job ages
 * and scores are stable), console errors collected, and the page objects ready to use.
 *
 *   test('...', async ({ cv, profile, results, boards }) => { ... })
 */
import { readFileSync } from 'node:fs';
import { test as base, expect, type Page } from '@playwright/test';
import { AppFrame } from '../pages/app-frame';
import { CvPage } from '../pages/cv-page';
import { DocumentsPage } from '../pages/documents-page';
import { ProfilePage } from '../pages/profile-page';
import { ResultsPage } from '../pages/results-page';
import { ResumePage } from '../pages/resume-page';
import { SettingsPage } from '../pages/settings-page';
import { TrackerPage } from '../pages/tracker-page';

export const BOARDS = {
  remotive: 'https://remotive.com/api/**',
  jobicy: 'https://jobicy.com/api/**',
  remoteok: 'https://remoteok.com/api**',
  remotejobs: 'https://remotejobs.org/api/**',
  arbeitnow: 'https://www.arbeitnow.com/api/**',
  'arbeitnow-uk': 'https://www.arbeitnow.co.uk/api/**',
  platsbanken: 'https://jobsearch.api.jobtechdev.se/**',
  weworkremotely: 'https://weworkremotely.com/**',
  greenhouse: 'https://boards-api.greenhouse.io/**',
} as const;
export type Board = keyof typeof BOARDS;

const isFeed = (board: Board): boolean => board === 'weworkremotely';
const fixture = (board: Board): string =>
  readFileSync(`tests/fixtures/api/${board}.${isFeed(board) ? 'xml' : 'json'}`, 'utf8');

/** Controls the fake job boards of one test. */
export class FakeBoards {
  readonly requests: string[] = [];
  private readonly failing = new Set<Board>();
  private readonly answers = new Map<Board, string>();
  private readonly held = new Map<Board, Promise<void>>();

  constructor(private readonly page: Page) {}

  async install(): Promise<void> {
    for (const board of Object.keys(BOARDS) as Board[]) {
      await this.page.route(BOARDS[board], async (route) => {
        this.requests.push(route.request().url());
        await this.held.get(board);
        if (this.failing.has(board)) {
          await route.fulfill({ status: 503, body: 'down', headers: { 'access-control-allow-origin': '*' } });
        } else {
          await route.fulfill({
            status: 200,
            contentType: isFeed(board) ? 'application/rss+xml' : 'application/json',
            headers: { 'access-control-allow-origin': '*' },
            body: this.answers.get(board) ?? fixture(board),
          });
        }
      });
    }
  }

  /** Replaces a board's recorded answer. */
  answer(board: Board, body: unknown): void {
    this.answers.set(board, JSON.stringify(body));
  }

  fail(board: Board): void {
    this.failing.add(board);
  }

  recover(board: Board): void {
    this.failing.delete(board);
  }

  /** The board does not answer until the returned function is called. */
  hold(board: Board): () => void {
    let release: () => void = () => undefined;
    this.held.set(board, new Promise((resolve) => (release = resolve)));
    return () => release();
  }
}

interface Fixtures {
  boards: FakeBoards;
  cv: CvPage;
  profile: ProfilePage;
  results: ResultsPage;
  resume: ResumePage;
  app: AppFrame;
  tracker: TrackerPage;
  documents: DocumentsPage;
  settings: SettingsPage;
  consoleErrors: string[];
}

export const test = base.extend<Fixtures>({
  consoleErrors: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    page.on('pageerror', (error) => errors.push(error.message));
    await use(errors);
  },
  boards: async ({ page }, use) => {
    await page.clock.setFixedTime(new Date('2026-12-22T12:00:00Z'));
    const boards = new FakeBoards(page);
    await boards.install();
    await use(boards);
  },
  cv: async ({ page, boards: _boards }, use) => {
    const cv = new CvPage(page);
    await cv.open();
    await use(cv);
  },
  profile: async ({ page }, use) => use(new ProfilePage(page)),
  results: async ({ page }, use) => use(new ResultsPage(page)),
  resume: async ({ page }, use) => use(new ResumePage(page)),
  app: async ({ page }, use) => use(new AppFrame(page)),
  tracker: async ({ page }, use) => use(new TrackerPage(page)),
  documents: async ({ page }, use) => use(new DocumentsPage(page)),
  settings: async ({ page }, use) => use(new SettingsPage(page)),
});

export { expect };
