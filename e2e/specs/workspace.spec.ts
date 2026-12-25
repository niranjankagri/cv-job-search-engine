import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import type { PageName } from '../pages/app-frame';
import { expect, test } from '../support/app-fixture';

const PAGES: readonly PageName[] = [
  'Start',
  'Dashboard',
  'My Profile',
  'Discover Jobs',
  'Saved Jobs',
  'Application Tracker',
  'Resume Builder',
  'Cover Letter',
  'Interview Preparation',
  'Settings',
];

test.describe('pages', () => {
  test('every page opens without a CV and says what to do', async ({ cv: _cv, app, page, consoleErrors }) => {
    for (const name of [...PAGES.slice(1), 'Start' as const]) {
      await app.open(name);
      await expect(page.locator('main h2')).toBeFocused();
      await expect(page.locator('main').getByRole('button').first()).toBeVisible();
    }
    expect(consoleErrors).toEqual([]);
  });

  test('a shared link has a preview card, and problems can be reported from every page', async ({ cv: _cv, page }) => {
    const image = await page.locator('meta[property="og:image"]').getAttribute('content');
    const card = await page.request.get(new URL(image!).pathname.split('/').pop()!);
    expect(card.headers()['content-type']).toBe('image/png');
    const link = page.getByTestId('feedback-link');
    await expect(link).toHaveAttribute('href', /cv-job-search-engine\/issues\/new\/choose$/);
    await expect(link).toHaveAttribute('rel', 'noopener');
  });

  test('back, forward and a reload keep the page', async ({ cv, app, tracker, page }) => {
    await cv.useSample('nurse');
    await app.open('Application Tracker');
    await expect(page).toHaveURL(/#\/applications$/);
    await app.open('Settings');
    await page.goBack();
    await expect(tracker.root).toBeVisible();
    await page.reload();
    await expect(tracker.root).toBeVisible();
    await page.goForward();
    await expect(page.getByTestId('settings-step')).toBeVisible();
  });

  for (const colorScheme of ['light', 'dark'] as const)
    test(`filled pages: no serious axe violations and nothing wider than the screen, ${colorScheme} @mobile`, async ({
      cv,
      profile,
      results,
      app,
      tracker,
      page,
    }) => {
      test.setTimeout(60_000);
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      const check = async (name: string) => {
        const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
        expect
          .soft(
            violations
              .filter((v) => v.impact === 'serious' || v.impact === 'critical')
              .map((v) => [name, v.id, ...v.nodes.map((n) => n.html)]),
          )
          .toEqual([]);
        const extra = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect.soft(extra, `${name} scrolls sideways`).toBeLessThanOrEqual(0);
      };
      await cv.useSample('software-tester');
      await profile.setPreference('Open to relocating abroad', true);
      await page.getByTestId('conditions').locator('summary').click();
      await page.getByTestId('companies').locator('summary').click();
      await check('profile');
      await profile.findJobs();
      await results.job(0).why.locator('summary').click();
      await results.job(0).saveButton.click();
      await results.job(0).status.selectOption({ label: 'Applied' });
      await results.filter('Country');
      await check('filters');
      await results.closeFilters();
      await results
        .job(1)
        .root.getByRole('button', { name: /^More actions for / })
        .click();
      await check('more actions');
      await page.keyboard.press('Escape');
      for (const index of [0, 1])
        await results
          .job(index)
          .root.getByRole('button', { name: /^Compare / })
          .click();
      await page.getByTestId('open-comparison').click();
      await check('comparison');
      await app.dialog.getByRole('button', { name: 'Close', exact: true }).click();
      await results.job(0).writeLetter();
      await check('letter');
      for (const name of [
        'Dashboard',
        'Saved Jobs',
        'Interview Preparation',
        'Settings',
        'Application Tracker',
      ] as const) {
        await app.open(name);
        await check(name);
      }
      await app.open('Dashboard');
      await page.getByTestId('report-week').click();
      await check('report');
      await app.confirm('Close');
      await app.open('My Profile');
      await page.getByTestId('site-access').locator('summary').click();
      await check('how sites are reached');
      await app.open('Application Tracker');
      await tracker.show('Board');
      await check('board');
      await tracker.openApplication('Senior QA Automation Engineer');
      await check('application');
    });

  test('a third larger text still fits on a phone @mobile', async ({ cv, profile, results, app, tracker, page }) => {
    await page.setViewportSize({ width: 412, height: 900 });
    await cv.useSample('software-tester');
    await profile.setPreference('Open to relocating abroad', true);
    await profile.findJobs();
    await results.job(0).why.locator('summary').click();
    await results.job(0).status.selectOption({ label: 'Interview scheduled' });
    await results.filter('Country');
    await results.closeFilters();
    // Wide letters too: the system font of Linux is wider than the one of Windows, so a problem shows on both.
    await page.evaluate(() => {
      document.documentElement.style.setProperty('font-size', '133%');
      document.body.style.setProperty('font-family', "Verdana, 'DejaVu Sans', sans-serif");
    });
    for (const name of [...PAGES.slice(1), 'Start' as const]) {
      await app.open(name);
      // The widest parts, named when the page is too wide.
      const wide = await page.evaluate(() =>
        document.documentElement.scrollWidth <= document.documentElement.clientWidth
          ? []
          : [...document.querySelectorAll('main *')]
              .filter((e) => e.getBoundingClientRect().right > document.documentElement.clientWidth)
              .map((e) => `${e.tagName} ${e.className} ${e.id}`)
              .slice(0, 5),
      );
      expect.soft(wide, name).toEqual([]);
    }
    await app.open('Application Tracker');
    await tracker.show('Board');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(
      0,
    );
  });

  for (const width of [768, 1024, 1920])
    test(`nothing is cut off at ${width} pixels`, async ({ cv, profile, results, app, page }) => {
      await page.setViewportSize({ width, height: 900 });
      await cv.useSample('nurse');
      await profile.findJobs();
      await expect(results.job(0).root).toBeVisible();
      for (const name of PAGES) {
        await app.open(name);
        const extra = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect.soft(extra, name).toBeLessThanOrEqual(0);
      }
    });
});

test.describe('settings', () => {
  test('the chosen colours win over the system and are kept @browsers', async ({ cv: _cv, settings, page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await settings.open();
    const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const light = await background();
    await settings.root.getByLabel('Colours').selectOption({ label: 'Dark' });
    await expect.poll(background).not.toBe(light);
    await page.reload();
    await expect.poll(background).not.toBe(light);
  });

  test('other weights give another score at once', async ({ cv, profile, results, settings, app, boards }) => {
    await cv.useSample('marketing-manager');
    await profile.findJobs();
    await results.searchFinished();
    await results.setMinScore(0);
    const before = await results.jobs.locator('.number').allTextContents();
    const requests = boards.requests.length;
    await settings.open();
    await settings.setWeight('Skills', 0);
    await settings.setWeight('Location', 100);
    await app.open('Discover Jobs');
    expect(await results.jobs.locator('.number').allTextContents()).not.toEqual(before);
    expect(boards.requests.length).toBe(requests);
  });

  test('a backup brings everything back, a broken file changes nothing @browsers', async ({
    cv,
    profile,
    results,
    app,
    settings,
    page,
  }) => {
    await cv.useSample('nurse');
    await profile.findJobs();
    await results.job(0).saveButton.click();
    await results.job(0).status.selectOption({ label: 'Applied' });
    await settings.open();
    const path = test.info().outputPath('backup.json');
    await (await settings.backup()).saveAs(path);
    expect(JSON.parse(readFileSync(path, 'utf8'))).toMatchObject({ format: 'cv-job-search-backup', version: 2 });

    await settings.forgetEverything('Forget everything');
    await settings.open();
    await settings.restore('package.json');
    await expect(app.status).toContainText(/backup/i);
    await app.open('Application Tracker');
    await expect(page.getByTestId('application')).toHaveCount(0);

    await settings.open();
    await settings.restore(path);
    await expect(app.status).toHaveText('Backup restored.');
    await app.open('Application Tracker');
    await expect(page.getByTestId('application')).toHaveCount(1);
    await app.open('My Profile');
    expect(await profile.chipTexts('titles')).toContain('Registered Nurse');
  });

  test('not remembering leaves nothing in the browser', async ({ cv, app, settings, page }) => {
    await cv.useSample('nurse');
    await settings.open();
    await settings.root.getByLabel(/^Remember my profile/).click();
    await app.confirm('Stop remembering');
    await page.reload();
    await app.open('My Profile');
    await expect(page.locator('main')).toContainText('Your CV comes first');
  });

  test('a browser without a language model is told so and nothing else changes', async ({
    cv,
    settings,
    resume,
    page,
  }) => {
    await cv.useSample('nurse');
    await settings.open();
    await settings.root.getByLabel("Use the browser's own language model").check();
    await expect(page.getByTestId('assistant-state')).toContainText('no model');
    await resume.open();
    await resume.createFor('Ward Nurse', 'Patient care');
    await expect(resume.preview).toContainText('Maria Jensen');
    await expect(page.locator('[data-testid^="assistant-improve"]')).toHaveCount(0);
  });
});

test('data of version 1 is taken over, and its cached answers make room', async ({ cv, profile, app, page }) => {
  await cv.useSample('nurse');
  await page.evaluate(() => {
    localStorage.setItem('cvjse:v1:profile', localStorage.getItem('cvjse:v2:profile')!);
    localStorage.removeItem('cvjse:v2:profile');
    localStorage.setItem('cvjse:cache:https://remotive.com/api', '{}');
  });
  await page.reload();
  await app.open('My Profile');
  expect(await profile.chipTexts('titles')).toContain('Registered Nurse');
  const keys = await page.evaluate(() => Object.keys(localStorage));
  expect(keys).toContain('cvjse:v2:profile');
  expect(keys.filter((key) => key.startsWith('cvjse:cache:') || key.startsWith('cvjse:v1:'))).toEqual([]);
});

test('personal details never leave the page, whatever is done @mobile @browsers', async ({
  cv,
  profile,
  results,
  resume,
  app,
  page,
}) => {
  const sent: string[] = [];
  page.on('request', (request) => {
    if (!request.url().startsWith('blob:'))
      sent.push(`${decodeURIComponent(request.url())} ${request.postData() ?? ''}`);
  });
  await cv.useSample('software-tester');
  await profile.findJobs();
  await results.job(0).resumeButton.click();
  await expect(resume.preview).toContainText('Alex Morgan');
  await resume.download('Download PDF');
  await app.open('Cover Letter');
  await page.getByTestId('write-letter').click();
  await app.open('Interview Preparation');
  await app.open('Dashboard');
  expect(sent.filter((request) => /weworkremotely|remotive/.test(request)).length).toBeGreaterThan(0);
  // Name, address, phone, employers and town of the CV.
  expect(
    sent.filter((request) => /Alex|Morgan|example\.com|98765|Northwind|Bluebird|Contoso|Pune/i.test(request)),
  ).toEqual([]);
});
