import { expect, test } from '../support/app-fixture';

test.describe('job comparison', () => {
  test.beforeEach(async ({ cv, profile, results }) => {
    await cv.useSample('software-tester');
    await profile.findJobs();
    await results.searchFinished();
  });

  const compare = (index: number) => ({ index, name: /^Compare / });

  test('two jobs side by side, with their differences, and an action for each @mobile', async ({ results, page }) => {
    const bar = page.getByTestId('compare-count');
    await expect(bar).toBeHidden();
    for (const { index, name } of [compare(0), compare(1)])
      await results.jobs.nth(index).getByRole('button', { name }).click();
    await expect(bar).toContainText('2 of 4 to compare');
    await page.getByTestId('open-comparison').click();
    const dialog = page.getByRole('dialog', { name: 'Compare jobs' });
    const table = dialog.getByTestId('job-comparison');
    await expect(table.getByRole('rowheader', { name: /^Overall match/ })).toBeVisible();
    const all = await table.locator('tbody tr').count();
    await dialog.getByLabel('Only where they differ').check();
    expect(await table.locator('tbody tr').count()).toBeLessThan(all);

    const save = dialog.getByRole('button', { name: /^Save / }).first();
    await save.click();
    await expect(dialog.getByRole('button', { name: /^Remove from saved/ })).toHaveCount(1);
    await expect(page.locator('.nav-count').filter({ hasText: /^1$/ })).toHaveCount(1);

    const overflow = await dialog.evaluate((d) => d.scrollWidth - d.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await dialog
      .getByRole('button', { name: /^Create resume for/ })
      .first()
      .click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 2 })).toHaveText(/resume/i);
  });

  test('a fifth job is refused with a reason; clearing starts again', async ({ results, page }) => {
    await results.setMinScore(0);
    await results.check('Also ineligible jobs');
    for (const index of [0, 1, 2, 3, 4])
      await results.jobs
        .nth(index)
        .getByRole('button', { name: /^Compare / })
        .click();
    await expect(page.getByTestId('status')).toContainText('4 jobs at a time');
    await page.getByRole('button', { name: 'Clear the comparison' }).click();
    await expect(page.getByTestId('compare-count')).toBeHidden();
  });
});
