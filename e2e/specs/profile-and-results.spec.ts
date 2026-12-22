import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '../support/app-fixture';

test.describe('editing the profile changes the ranking', () => {
  test('adding a missing skill raises the score at once, without a new search', async ({ cv, profile, results, boards }) => {
    await cv.useSample('software-tester');
    await profile.findJobs();
    const before = await results.jobTitled('Senior QA Automation Engineer').scoreValue();
    const requests = boards.requests.length;

    await results.editProfile();
    await profile.add('skills', 'Kubernetes');
    await expect(profile.chip('skills', 'Kubernetes')).toHaveClass(/core/);
    await profile.root.page().getByRole('button', { name: '3. Jobs' }).click();

    const after = results.jobTitled('Senior QA Automation Engineer');
    expect(await after.scoreValue()).toBeGreaterThan(before);
    await expect(after.missingSkills).toHaveCount(0);
    expect(boards.requests.length).toBe(requests);
  });

  test('remote only: on-site jobs become "not open to you"', async ({ cv, profile, results }) => {
    await cv.useSample('marketing-manager');
    await profile.setPreference('On-site or hybrid in my country', false);
    await profile.findJobs();
    await results.setMinScore(0);
    expect(await results.titles()).not.toContain('Digital Marketing Manager (m/w/d)');
  });

  test('excluded words hide jobs; removed and typed chips are kept after a reload', async ({ cv, profile, results, page }) => {
    await cv.useSample('marketing-manager');
    await profile.add('exclude', 'HubSpot');
    await profile.remove('skills', 'Copywriting');
    await profile.findJobs();
    await results.setMinScore(0);
    expect(await results.titles()).not.toContain('Content Marketing Manager');

    await page.reload();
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
    await expect(results.jobs).toHaveCount(all - 2);
    await results.check('Remote only', false);
    await results.sortBy('Newest');
    await expect(results.job(0).title).toHaveText('QA Engineer');
  });

  test('saved jobs stay after a reload and are listed under "Saved"', async ({ cv, profile, results, page }) => {
    await cv.useSample('nurse');
    await profile.findJobs();
    await results.job(0).saveButton.click();
    await expect(results.job(0).saveButton).toHaveAttribute('aria-pressed', 'true');

    await page.reload();
    await profile.findJobs();
    await results.check(/^Saved \(1\)$/);
    await expect(results.jobs).toHaveCount(1);
    await expect(results.job(0).title).toHaveText('Clinical Nurse Educator');
  });

  test('a board that is down is named, the others still show', async ({ cv, profile, results, boards }) => {
    boards.fail('jobicy');
    await cv.useSample('software-tester');
    await profile.findJobs();
    await expect(results.sourceErrors).toHaveText('Jobicy could not be reached (HTTP 503 from jobicy.com).');
    await expect(results.job(0).title).toHaveText('Senior QA Automation Engineer');
  });

  test('"Forget everything" clears the profile and saved jobs', async ({ cv, profile, results, page }) => {
    await cv.useSample('nurse');
    await profile.findJobs();
    await results.job(0).saveButton.click();
    await page.getByTestId('forget').click();
    await expect(cv.root).toBeVisible();
    await page.reload();
    await expect(cv.root).toBeVisible();
    expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('cvjse:')))).toEqual([]);
  });
});

test.describe('accessibility', () => {
  test('no serious axe violations on any step @mobile', async ({ cv, profile, results, resume, page }) => {
    const check = async () => {
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
      expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
    };
    await check();
    await cv.useSample('software-tester');
    await expect(profile.root).toBeVisible();
    await check();
    await profile.findJobs();
    await expect(results.job(0).root).toBeVisible();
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
    await expect(page.getByRole('heading', { name: '3. Jobs for you' })).toBeFocused();
    await expect(cv.root).toHaveCount(0);
  });
});
