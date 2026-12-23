import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '../support/app-fixture';

test.describe('editing the profile changes the ranking', () => {
  test('adding a missing skill raises the score at once, without a new search', async ({
    cv,
    profile,
    results,
    boards,
    app,
  }) => {
    await cv.useSample('software-tester');
    await profile.remove('skills', 'Playwright');
    await profile.findJobs();
    const before = await results.jobTitled('Senior QA Automation Engineer').scoreValue();
    const requests = boards.requests.length;

    await results.editProfile();
    await profile.add('skills', 'Playwright');
    await profile.add('skills', 'Kubernetes');
    await expect(profile.chip('skills', 'Kubernetes')).toHaveClass(/core/);
    await app.open('Discover Jobs');

    const after = results.jobTitled('Senior QA Automation Engineer');
    expect(await after.scoreValue()).toBeGreaterThan(before);
    await expect(after.missingSkills).toHaveCount(0);
    expect(boards.requests.length).toBe(requests);
  });

  test('remote only: on-site jobs become "not open to you"', async ({ cv, profile, results }) => {
    await cv.useSample('marketing-manager');
    await profile.setPreference('On-site in my country', false);
    await profile.setPreference('Hybrid in my country', false);
    await profile.findJobs();
    await results.setMinScore(0);
    expect(await results.titles()).not.toContain('Digital Marketing Manager (m/w/d)');
  });

  test('excluded words hide jobs; removed and typed chips are kept after a reload', async ({
    cv,
    profile,
    results,
    app,
    page,
  }) => {
    await cv.useSample('marketing-manager');
    await profile.add('exclude', 'HubSpot');
    await profile.remove('skills', 'Copywriting');
    await profile.findJobs();
    await results.setMinScore(0);
    expect(await results.titles()).not.toContain('Content Marketing Manager');

    await page.reload();
    await app.open('My Profile');
    expect(await profile.chipTexts('exclude')).toEqual(['HubSpot']);
    expect(await profile.chipTexts('skills')).not.toContain('Copywriting');
  });
});

test.describe('results', () => {
  test('filters: text, remote only, sort by newest', async ({ cv, profile, results }) => {
    await cv.useSample('marketing-manager');
    await profile.findJobs();
    await results.setMinScore(0);
    await results.check('Also jobs not open to me');
    const all = await results.jobs.count();

    await results.filterText('berlin');
    await expect(results.jobs).toHaveCount(1);
    await results.filterText('');
    await results.check('Remote only');
    await expect(results.jobs).toHaveCount(all - 8);
    await results.check('Remote only', false);
    await results.sortBy('Newest');
    await expect(results.job(0).title).toHaveText('QA Engineer');
  });

  test('saved jobs stay after a reload and are listed under "Saved"', async ({
    cv,
    profile,
    results,
    app,
    boards,
    page,
  }) => {
    await cv.useSample('nurse');
    await profile.findJobs();
    await results.job(0).saveButton.click();
    await expect(results.job(0).saveButton).toHaveAttribute('aria-pressed', 'true');

    await page.reload();
    // Without a new search: on the page for saved jobs, and as a filter of the results.
    const requests = boards.requests.length;
    await app.open('Saved Jobs');
    await expect(page.getByTestId('saved-step').getByTestId('job')).toHaveCount(1);
    expect(boards.requests.length).toBe(requests);
    await app.open('Discover Jobs');
    await results.check(/^Saved \(1\)$/);
    await expect(results.jobs).toHaveCount(1);
    await expect(results.job(0).title).toHaveText('Clinical Nurse Educator');
  });

  test('a long list grows on demand and the focus goes to the first new job', async ({
    cv,
    profile,
    results,
    boards,
  }) => {
    const job = (n: number) => ({
      id: n,
      title: `Nurse ${n}`,
      url: `https://remotive.com/n/${n}`,
      company_name: `Clinic ${n}`,
      candidate_required_location: 'Worldwide',
      description: 'Patient care',
      publication_date: '2026-12-20T09:00:00',
    });
    boards.answer('remotive', { jobs: Array.from({ length: 40 }, (_, i) => job(i + 1)) });
    await cv.useSample('nurse');
    await profile.findJobs();
    await expect(results.jobs).toHaveCount(25);
    await results.showMore.click();
    await expect(results.showMore).toHaveCount(0);
    expect(await results.jobs.count()).toBeGreaterThanOrEqual(40);
    await expect(results.job(25).title.getByRole('link')).toBeFocused();
  });

  test('a job shows its description on demand, and every board its count', async ({ cv, profile, results }) => {
    await cv.useSample('software-tester');
    await profile.findJobs();
    await expect(results.boardCounts).toHaveCount(8);
    const { description } = results.job(0);
    await description.getByText('Job description').click();
    await expect(description).toContainText('Playwright');
  });

  test('links to the big job sites follow the chosen role and carry nothing else @mobile', async ({
    cv,
    profile,
    results,
  }) => {
    await cv.useSample('software-tester');
    await profile.findJobs();
    const linkedIn = results.webSearch.getByRole('link', { name: 'LinkedIn' });
    await expect(linkedIn).toHaveAttribute('href', /keywords=QA\+Automation\+Engineer&location=Pune%2C\+India/);
    await expect(linkedIn).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(results.webSearch.getByRole('link', { name: 'Naukri' })).toBeVisible();
    await results.webSearch.getByLabel('Role').selectOption('Automation Engineer');
    await expect(linkedIn).toHaveAttribute('href', /keywords=Automation\+Engineer&/);
    for (const link of await results.webSearch.getByRole('link').all())
      expect(await link.getAttribute('href')).not.toMatch(/Morgan|example\.com/i);
  });

  test('a board that is down is named, the others still show', async ({ cv, profile, results, boards }) => {
    boards.fail('jobicy');
    await cv.useSample('software-tester');
    await profile.findJobs();
    await expect(results.sourceErrors).toHaveText('Jobicy could not be reached (HTTP 503 from jobicy.com).');
    await expect(results.job(0).title).toHaveText('Senior QA Automation Engineer');
  });

  test('the button "Forget everything" clears the profile and saved jobs, after a question', async ({
    cv,
    profile,
    results,
    settings,
    page,
  }) => {
    await cv.useSample('nurse');
    await profile.findJobs();
    await results.job(0).saveButton.click();
    await settings.forgetEverything('Cancel');
    await expect(settings.root).toBeVisible();
    await settings.forgetEverything('Forget everything');
    await expect(cv.root).toBeVisible();
    await page.reload();
    await expect(cv.root).toBeVisible();
    expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('cvjse:')))).toEqual([]);
  });
});

test.describe('accessibility', () => {
  for (const colorScheme of ['light', 'dark'] as const)
    test(`no serious axe violations on any step, ${colorScheme} @mobile`, async ({
      cv,
      profile,
      results,
      resume,
      page,
    }) => {
      await page.emulateMedia({ colorScheme });
      const check = async () => {
        const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
        expect(
          violations
            .filter((v) => v.impact === 'serious' || v.impact === 'critical')
            .map((v) => [v.id, ...v.nodes.map((n) => n.html)]),
        ).toEqual([]);
      };
      await check();
      await cv.useSample('software-tester');
      await expect(profile.root).toBeVisible();
      await check();
      await profile.findJobs();
      await expect(results.job(0).root).toBeVisible();
      await check();
      await results.job(0).description.getByText('Job description').click();
      await check();
      await results.job(0).resumeButton.click();
      await expect(resume.preview).toBeVisible();
      await check();
    });

  test('the whole flow works with the keyboard', async ({ cv, page }) => {
    await page.getByRole('button', { name: 'Nurse (Denmark)' }).focus();
    await page.keyboard.press('Enter');
    await page.getByTestId('find-jobs').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Discover jobs' })).toBeFocused();
    await expect(cv.root).toHaveCount(0);
  });
});
