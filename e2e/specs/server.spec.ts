/** The page as the app's own server delivers it (dist-server). Job services and the language model are answered here. */
import { spawn, type ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, test } from '../support/app-fixture';

const CODE = 'test-access-code';
const SERVICES = {
  'himalayas.app': 'himalayas',
  'www.workingnomads.com': 'workingnomads',
  'api.adzuna.com': 'adzuna',
} as const;

let server: ChildProcess;
let address = '';

test.describe('with the server', () => {
  test.beforeAll(async () => {
    const port = 5200 + test.info().parallelIndex;
    address = `http://localhost:${port}/`;
    server = spawn(process.execPath, ['dist-server/main.js'], {
      env: {
        ...process.env,
        PORT: String(port),
        ADZUNA_APP_ID: 'id',
        ADZUNA_APP_KEY: 'key',
        ANTHROPIC_API_KEY: 'not-a-real-key',
        ACCESS_CODE: CODE,
      },
    });
    await expect.poll(async () => (await fetch(`${address}healthz`).catch(() => undefined))?.status).toBe(200);
  });
  test.afterAll(() => {
    server.kill();
  });

  test.beforeEach(async ({ page, boards: _boards }) => {
    await page.route(`${address}api/jobs?**`, (route) => {
      const { host } = new URL(new URL(route.request().url()).searchParams.get('url') ?? '');
      const name = SERVICES[host as keyof typeof SERVICES];
      return route.fulfill({ json: JSON.parse(readFileSync(`tests/fixtures/api/${name}.json`, 'utf8')) });
    });
    await page.goto(address);
  });

  test('searches the boards that a page cannot ask, and names Adzuna on its ads', async ({
    page,
    profile,
    results,
    consoleErrors,
  }) => {
    await page.locator('[data-sample="software-tester"]').click();
    await expect(page.getByLabel(/^Himalayas:/)).toBeChecked();
    await page.getByTestId('companies').locator('summary').click();
    await expect(page.getByTestId('companies')).toContainText('Workiva');
    await profile.setPreference('Open to relocating abroad', true);
    await profile.findJobs();
    await results.searchFinished();
    await expect(page.getByRole('contentinfo')).toContainText('Working Nomads');
    const ad = page.getByTestId('job').filter({ hasText: 'Isar Pumpen' });
    await page.getByPlaceholder('Title, company, place').fill('Isar Pumpen');
    await page.getByLabel('Also jobs not open to me').check();
    const label = ad.getByRole('link', { name: 'Jobs by Adzuna' });
    await expect(label).toHaveAttribute('href', 'https://www.adzuna.com');
    const box = await label.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(116);
    expect(box?.height).toBeGreaterThanOrEqual(23);
    expect(consoleErrors).toEqual([]);
  });

  test('the language model on the server: off at first, says where texts go, needs the code', async ({
    page,
    app,
    settings,
    documents,
    results,
    profile,
  }) => {
    const sent: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/api/assistant')) sent.push(request.postData() ?? '');
    });
    await page.locator('[data-sample="software-tester"]').click();
    await profile.findJobs();
    await results.searchFinished();
    await results.job(0).letterButton.click();
    await expect(documents.letter.getByRole('button', { name: 'Improve the wording' })).toHaveCount(0);

    await settings.open();
    const part = page.getByTestId('server-assistant');
    await expect(part).toContainText('sent to this app\u2019s server and from there to Anthropic');
    await part.getByLabel(/Use the language model on the server/).check();
    await expect(page.getByTestId('assistant-state')).toContainText('Enter the access code');
    const code = part.getByLabel(/^Access code/);
    await code.fill('wrong-code');
    await code.blur();
    await expect(page.getByTestId('assistant-state')).toContainText('Ready');
    expect(sent).toEqual([]);

    // The real server refuses the wrong code.
    await app.open('Cover Letter');
    const improve = documents.letter.getByRole('button', { name: 'Improve the wording' });
    await improve.click();
    await expect(documents.letter).toContainText('The access code is not right');
    expect(sent).toHaveLength(1);

    await page.route('**/api/assistant', async (route) => {
      expect(route.request().headers()['x-access-code']).toBe(CODE);
      const { input } = route.request().postDataJSON() as { input: string };
      await route.fulfill({ json: { text: input.replace('I am writing to apply', 'I would like to apply') } });
    });
    await settings.open();
    await code.fill(CODE);
    await code.blur();
    await app.open('Cover Letter');
    await improve.click();
    await documents.letter.getByRole('button', { name: 'Use this text' }).click();
    await expect(documents.letterText).toHaveValue(/I would like to apply/);
  });
});
