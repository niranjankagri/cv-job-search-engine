/**
 * Test fixture: a page whose job boards answer from tests/fixtures/api, a fixed clock (22 Dec 2026, so job ages
 * and scores are stable), console errors collected, and the four page objects ready to use.
 *
 *   test('...', async ({ cv, profile, results, boards }) => { ... })
 */
import { readFileSync } from 'node:fs';
import { test as base, expect, type Page } from '@playwright/test';
import { CvPage } from '../pages/cv-page';
import { ProfilePage } from '../pages/profile-page';
import { ResultsPage } from '../pages/results-page';
import { ResumePage } from '../pages/resume-page';

export const BOARDS = {
  remotive: 'https://remotive.com/api/**',
  jobicy: 'https://jobicy.com/api/**',
  remoteok: 'https://remoteok.com/api**',
  remotejobs: 'https://remotejobs.org/api/**',
  arbeitnow: 'https://www.arbeitnow.com/api/**',
  'arbeitnow-uk': 'https://www.arbeitnow.co.uk/api/**',
  platsbanken: 'https://jobsearch.api.jobtechdev.se/**',
} as const;
export type Board = keyof typeof BOARDS;

const fixture = (board: Board): string => readFileSync(`tests/fixtures/api/${board}.json`, 'utf8');

/** Controls the fake job boards of one test. */
export class FakeBoards {
  readonly requests: string[] = [];
  private readonly failing = new Set<Board>();
  private readonly answers = new Map<Board, string>();

  constructor(private readonly page: Page) {}

  async install(): Promise<void> {
    for (const board of Object.keys(BOARDS) as Board[]) {
      await this.page.route(BOARDS[board], async (route) => {
        this.requests.push(route.request().url());
        if (this.failing.has(board)) {
          await route.fulfill({ status: 503, body: 'down', headers: { 'access-control-allow-origin': '*' } });
        } else {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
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
}

interface Fixtures {
  boards: FakeBoards;
  cv: CvPage;
  profile: ProfilePage;
  results: ResultsPage;
  resume: ResumePage;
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
});

export { expect };
