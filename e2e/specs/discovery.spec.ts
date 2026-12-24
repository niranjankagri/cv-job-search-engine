import { HIDE } from '../pages/results-page';
import { expect, test } from '../support/app-fixture';

test.describe('searching the boards', () => {
  test('jobs show while a slow board is still answering, and the search can be stopped', async ({
    cv,
    profile,
    results,
    boards,
    page,
  }) => {
    boards.hold('platsbanken');
    await cv.useSample('software-tester');
    await profile.findJobs();
    await expect(results.job(0).title).toHaveText('Senior QA Automation Engineer');
    await expect(results.boardCounts.filter({ hasText: 'Platsbanken ...' })).toBeVisible();
    await page.getByTestId('stop-search').click();
    await expect(page.getByTestId('stop-search')).toHaveCount(0);
    await expect(results.job(0).title).toHaveText('Senior QA Automation Engineer');
  });

  test('skeletons stand in while nothing has arrived', async ({ cv, profile, page, boards, results }) => {
    const release = (
      [
        'remotive',
        'jobicy',
        'remoteok',
        'remotejobs',
        'arbeitnow',
        'arbeitnow-uk',
        'platsbanken',
        'weworkremotely',
      ] as const
    ).map((b) => boards.hold(b));
    await cv.useSample('nurse');
    await profile.findJobs();
    await expect(page.getByTestId('skeletons')).toBeVisible();
    release.forEach((go) => go());
    await expect(results.job(0).root).toBeVisible();
    await expect(page.getByTestId('skeletons')).toHaveCount(0);
  });

  test('trying again asks only the board that failed', async ({ cv, profile, results, boards, page }) => {
    boards.fail('jobicy');
    await cv.useSample('software-tester');
    await profile.findJobs();
    await results.searchFinished();
    await expect(results.sourceErrors).toHaveCount(1);
    boards.recover('jobicy');
    const before = boards.requests.length;
    await page.getByTestId('retry-boards').click();
    await expect(results.sourceErrors).toHaveCount(0);
    const again = boards.requests.slice(before);
    expect(again.length).toBeGreaterThan(0);
    expect(again.filter((url) => !url.startsWith('https://jobicy.com/'))).toEqual([]);
  });

  test('all boards down is said, and is not "no jobs"', async ({ cv, profile, results, boards }) => {
    for (const board of [
      'remotive',
      'jobicy',
      'remoteok',
      'remotejobs',
      'arbeitnow',
      'arbeitnow-uk',
      'platsbanken',
      'weworkremotely',
    ] as const)
      boards.fail(board);
    await cv.useSample('nurse');
    await profile.findJobs();
    await expect(results.empty).toContainText('No job board answered');
    await expect(results.webSearch).toBeVisible();
  });

  test('a company career page is searched only after it was chosen', async ({ cv, profile, results, boards, page }) => {
    await cv.useSample('software-tester');
    await profile.findJobs();
    await results.searchFinished();
    expect(boards.requests.filter((url) => url.includes('greenhouse'))).toEqual([]);
    await results.editProfile();
    await page.getByTestId('companies').locator('summary').click();
    await page
      .getByLabel('Another company: the address of its career page')
      .fill('https://boards.greenhouse.io/cloudflare');
    await page.getByRole('button', { name: 'Add company' }).click();
    await expect(page.getByTestId('companies')).toContainText('(1 chosen)');
    await profile.findJobs();
    await expect.poll(() => boards.requests.filter((url) => url.includes('greenhouse')).length).toBeGreaterThan(0);
  });
});

test.describe('filters', () => {
  test('chips name what is active; one or all can be removed; they survive a reload', async ({
    cv,
    profile,
    results,
    page,
  }) => {
    await cv.useSample('marketing-manager');
    await profile.findJobs();
    await results.setMinScore(0);
    await results.check('Also ineligible jobs');
    const all = await results.jobs.count();
    await (await results.filter('Hybrid')).check();
    await (await results.filter('Country')).selectOption({ label: 'Germany' });
    await results.closeFilters();
    await expect(results.chips).toContainText(['Germany', 'Hybrid']);
    expect(await results.jobs.count()).toBeLessThan(all);

    await page.reload();
    await expect(results.chips).toContainText(['Germany', 'Hybrid']);
    await results.removeFilter('Hybrid');
    await expect(results.chips.filter({ hasText: 'Hybrid' })).toHaveCount(0);
    await page.getByTestId('clear-filters').click();
    await expect(results.chips.filter({ hasText: 'Germany' })).toHaveCount(0);
  });

  test('a saved search brings its filters back', async ({ cv, profile, results, app, page }) => {
    await cv.useSample('software-tester');
    await profile.findJobs();
    await results.check('Remote only');
    await results.root.getByRole('button', { name: 'Save this search' }).click();
    await app.dialog.getByLabel('Name').fill('Remote QA');
    await app.confirm('Save');
    await page.getByTestId('clear-filters').click();
    await expect(results.root.getByRole('checkbox', { name: 'Remote only' })).not.toBeChecked();
    await results.root.getByRole('button', { name: 'Use saved search Remote QA' }).click();
    await expect(results.root.getByRole('checkbox', { name: 'Remote only' })).toBeChecked();
  });

  test('the button "Not interested" hides a job until it is asked for', async ({ cv, profile, results }) => {
    await cv.useSample('software-tester');
    await profile.findJobs();
    const title = 'Senior QA Automation Engineer';
    await results.jobTitled(title).dismiss();
    await expect(results.jobTitled(title).root).toHaveCount(0);
    await expect(results.count).toContainText('1 dismissed or rejected');
    await (await results.filter('Hide jobs I am not interested in')).uncheck();
    await results.closeFilters();
    await expect(results.jobTitled(title).root).toBeVisible();
  });

  test('hiding a job can be taken back at once', async ({ cv, profile, results, page }) => {
    await cv.useSample('software-tester');
    await profile.findJobs();
    await results.searchFinished();
    const title = (await results.titles())[0]!;
    await results.job(0).dismiss();
    await expect(results.jobTitled(title).root).toHaveCount(0);
    await page.getByTestId('undo').click();
    await expect(results.jobTitled(title).root).toBeVisible();
  });

  test('quick filters, and a drawer that says how many jobs are left @mobile', async ({
    cv,
    profile,
    results,
    page,
  }) => {
    await cv.useSample('software-tester');
    await profile.findJobs();
    await results.searchFinished();
    const quick = page.getByTestId('quick-strong');
    await quick.click();
    await expect(quick).toHaveAttribute('aria-pressed', 'true');
    const strong = await results.jobs.count();
    for (const verdict of await results.jobs.locator('.verdict').allTextContents())
      expect(verdict).toBe('Strong match');

    await (await results.filter('Company contains')).fill('nobody');
    await expect(page.getByTestId('close-filters')).toHaveText('Show 0 jobs');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('open-filters')).toBeFocused();
    await expect(results.chips.first()).toContainText(`hides ${strong}`);
    await page.getByTestId('clear-filters').click();
    await expect(quick).toHaveAttribute('aria-pressed', 'false');
  });

  test('the list of further actions works with the keyboard', async ({ cv, profile, results, page }) => {
    await cv.useSample('software-tester');
    await profile.findJobs();
    await results.searchFinished();
    const card = results.job(0).root;
    const more = card.getByRole('button', { name: /^More actions for / });
    await more.focus();
    await page.keyboard.press('ArrowDown');
    await expect(more).toHaveAttribute('aria-expanded', 'true');
    await expect(card.getByRole('button', { name: /^Write cover letter for / })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(card.getByRole('button', { name: HIDE })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(more).toBeFocused();
    await expect(more).toHaveAttribute('aria-expanded', 'false');
  });

  test('opened descriptions stay open while something else on the card changes', async ({
    cv,
    profile,
    results,
    app,
  }) => {
    await cv.useSample('software-tester');
    await profile.findJobs();
    const job = results.job(0);
    await job.description.locator('summary').click();
    await job.saveButton.click();
    await expect(job.saveButton).toBeFocused();
    await expect(job.description).toHaveAttribute('open', '');
    await app.open('Dashboard');
    await app.open('Discover Jobs');
    await expect(job.description).toHaveAttribute('open', '');
  });

  test('why this score: parts, coverage and the words of the posting', async ({ cv, profile, results }) => {
    await cv.useSample('software-tester');
    await profile.findJobs();
    const { why, badges } = results.job(0);
    await why.locator('summary').click();
    await expect(why).toContainText('Optional skills0 of 1 (0%)');
    await expect(why).toContainText('Nice to have: Kubernetes');
    await expect(badges.first()).toHaveText('Eligible now');
  });

  test('relocation does not depend on the wish to work on site at home', async ({ cv, profile, results }) => {
    await cv.useSample('software-tester');
    await profile.setPreference('On-site in my country', false);
    await profile.setPreference('Hybrid in my country', false);
    await profile.setPreference('Open to relocating abroad', true);
    await profile.root.getByRole('textbox', { name: 'Countries you would move to' }).fill('Germany');
    await profile.root.getByRole('textbox', { name: 'Countries you would move to' }).press('Enter');
    await profile.findJobs();
    await expect(results.jobTitled('QA Engineer (m/f/d)').root).toContainText('On-site in Munich');
    await expect(results.jobTitled('QA Engineer (m/f/d)').badges).toContainText(['Verification required', 'On-site']);
  });
});

test('feedback ranks by the own choices once that is switched on, and can be forgotten @mobile', async ({
  cv,
  profile,
  results,
  settings,
  app,
  page,
}) => {
  await cv.useSample('software-tester');
  await profile.findJobs();
  await results.searchFinished();
  const card = results.jobTitled('Senior QA Automation Engineer');
  const score = await card.score.textContent();
  await card.choose(/^Relevant job$/);
  await expect(app.status).toContainText('Noted: relevant job');

  await settings.open();
  await settings.root.getByLabel('Learn from my choices').check();
  await expect(page.getByTestId('signals')).toContainText('you called relevant 1');
  await app.open('Discover Jobs');
  await expect(card.root.getByTestId('preference')).toContainText('Ranked higher by your choices');
  await expect(card.score).toHaveText(score ?? '');

  await settings.open();
  await settings.root.getByRole('button', { name: 'Forget what was learned' }).click();
  await app.confirm('Forget it');
  await expect(settings.root).toContainText('Nothing learned yet');
});
