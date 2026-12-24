import { readFileSync } from 'node:fs';
import { expect, test } from '../support/app-fixture';

test('a weekly report to read and to download @mobile', async ({ cv, profile, results, app, page, consoleErrors }) => {
  await cv.useSample('software-tester');
  await profile.findJobs();
  await results.searchFinished();
  await results.job(0).status.selectOption({ label: 'Applied' });
  await app.open('Dashboard');
  await expect(page.getByTestId('report-week')).toContainText('New');
  await page.getByTestId('report-week').click();
  await expect(page.getByTestId('report-best')).toContainText('Senior QA Automation Engineer');
  await expect(page.getByTestId('report-applications')).toContainText('2026-12-22');
  await expect(page.getByTestId('report-emerging')).toContainText('Needs at least 10');

  for (const [name, start] of [
    ['CSV', '\uFEFFSection,Item'],
    ['PDF', '%PDF-'],
  ] as const) {
    const waiting = page.waitForEvent('download');
    await app.dialog.getByRole('button', { name: `Download ${name}` }).click();
    const file = await waiting;
    expect(file.suggestedFilename()).toBe(`job-search-week-2026-12-22.${name.toLowerCase()}`);
    expect(readFileSync(await file.path(), 'utf8').startsWith(start)).toBe(true);
  }
  await app.confirm('Close');
  await expect(page.getByTestId('report-week')).not.toContainText('New');
  expect(consoleErrors).toEqual([]);
});

test('a board that goes down keeps its last jobs, and the page says so', async ({
  cv,
  profile,
  results,
  boards,
  page,
}) => {
  await cv.useSample('software-tester');
  await profile.findJobs();
  await results.searchFinished();
  const before = await results.count.textContent();
  boards.fail('remotive');
  await results.root.getByRole('button', { name: 'Refresh from the boards' }).click();
  await expect(page.getByTestId('source-stale')).toContainText('Remotive did not answer');
  await results.searchFinished();
  await expect(results.count).toHaveText(before ?? '');

  await results.editProfile();
  await expect(profile.root.getByLabel(/^Remotive:/)).toBeVisible();
  await expect(profile.root).toContainText('did not answer last time');
  await page.getByTestId('site-access').locator('summary').click();
  await expect(page.getByTestId('site-access')).toContainText('Its terms forbid programs to collect jobs');
});
