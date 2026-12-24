import { readFileSync } from 'node:fs';
import { expect, test } from '../support/app-fixture';

test.describe('application tracker', () => {
  test('from a job card to an interview, with history, notes and reminder, kept after a reload @mobile @browsers', async ({
    cv,
    profile,
    results,
    tracker,
    app,
    page,
    consoleErrors,
  }) => {
    await cv.useSample('software-tester');
    await profile.findJobs();
    await results.job(0).status.selectOption({ label: 'Applied' });
    await expect(results.job(0).badges.filter({ hasText: 'Applied' })).toBeVisible();

    await app.open('Application Tracker');
    await tracker.openApplication('Senior QA Automation Engineer');
    await expect(tracker.dialog.getByLabel('Applied on')).toHaveValue('2026-12-22');
    await tracker.dialog.getByLabel('Status').selectOption({ label: 'Interview scheduled' });
    await tracker.dialog.locator('#a-interview').fill('2026-12-28T10:30');
    await tracker.dialog.getByRole('button', { name: 'Add interview' }).click();
    await tracker.dialog.getByLabel('Notes').fill('Ask about the test lab');
    await expect(tracker.dialog.locator('.history li')).toHaveCount(2);
    await tracker.dialog.getByRole('button', { name: 'Done' }).click();
    await expect(tracker.reminders).toContainText('Interview 28 Dec 2026, 10:30');

    await page.reload();
    await expect(tracker.application('Senior QA Automation Engineer')).toContainText('Ask about the test lab');
    await tracker.openApplication('Senior QA Automation Engineer');
    await expect(tracker.dialog.locator('.history li')).toHaveCount(2);
    expect(consoleErrors).toEqual([]);
  });

  test('own entries, the board, and a warning for a second application to a company', async ({
    cv,
    profile,
    results,
    tracker,
    app,
  }) => {
    await cv.useSample('software-tester');
    await app.open('Application Tracker');
    await tracker.root.getByTestId('add-application').click();
    await tracker.dialog.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(tracker.dialog.getByRole('alert')).toHaveText('A title and a company are needed.');
    await tracker.dialog.getByRole('button', { name: 'Cancel' }).click();

    await tracker.add({ title: 'Test Lead', company: 'Brightpath Labs' });
    await tracker.show('Board');
    await expect(tracker.column('Applied').getByTestId('application')).toHaveCount(1);
    await tracker.application('Test Lead').getByRole('combobox').selectOption({ label: 'Offer received' });
    await expect(tracker.column('Offer received').getByTestId('application')).toHaveCount(1);

    await app.open('My Profile');
    await profile.findJobs();
    await expect(results.job(0).root.getByTestId('duplicate-warning')).toContainText(
      'You already applied to Brightpath Labs: Test Lead',
    );
  });

  test('exports for spreadsheets cannot carry a formula', async ({ cv: _cv, tracker, app }) => {
    await app.open('Application Tracker');
    await tracker.add({ title: '=HYPERLINK("https://example.com")', company: 'Example' });
    const csv = readFileSync(await (await tracker.export('CSV')).path(), 'utf8');
    expect(csv).toContain(`"'=HYPERLINK(""https://example.com"")"`);
    const xlsx = readFileSync(await (await tracker.export('Excel')).path());
    expect(xlsx.subarray(0, 2).toString()).toBe('PK');
    expect(xlsx.toString('latin1')).not.toContain('<f>');
  });

  test('a deleted application is gone only after the question was answered', async ({
    cv: _cv,
    tracker,
    app,
    page,
  }) => {
    await app.open('Application Tracker');
    await tracker.add({ title: 'Cook', company: 'Bistro' });
    await tracker.openApplication('Cook');
    await tracker.dialog.getByRole('button', { name: 'Delete application' }).click();
    await page.getByTestId('cancel').click();
    await tracker.dialog.getByRole('button', { name: 'Delete application' }).click();
    await page.getByTestId('confirm').click();
    await expect(tracker.applications).toHaveCount(0);
    await expect(tracker.dialog).toHaveCount(0);
  });

  test('the dashboard counts exactly what was found and tracked @mobile', async ({
    cv,
    profile,
    results,
    app,
    page,
  }) => {
    await cv.useSample('software-tester');
    await profile.findJobs();
    await results.searchFinished();
    await results.job(0).saveButton.click();
    await results.job(0).status.selectOption({ label: 'Applied' });
    await results.job(1).status.selectOption({ label: 'Rejected' });
    const total = (await results.count.textContent())?.match(/of (\d+) jobs/)?.[1] ?? '';
    await app.open('Dashboard');
    const tile = (id: string) => page.getByTestId(`tile-${id}`).locator('.tile-value');
    await expect(tile('discovered')).toHaveText(total);
    await expect(tile('saved')).toHaveText('1');
    await expect(tile('sent')).toHaveText('2');
    await expect(tile('rejected')).toHaveText('1');
    await expect(tile('interviews')).toHaveText('0');
    await page.getByLabel('Board', { exact: true }).selectOption({ label: 'Remotive' });
    await expect(tile('discovered')).toHaveText('3');
  });

  test('a dashboard number opens exactly its jobs, and the earlier filters come back @mobile', async ({
    cv,
    profile,
    results,
    app,
    page,
  }) => {
    await cv.useSample('software-tester');
    await profile.findJobs();
    await results.searchFinished();
    await results.filterText('zzz');
    await expect(results.empty).toBeVisible();
    for (const id of ['discovered', 'eligible', 'check', 'ineligible', 'strong']) {
      await app.open('Dashboard');
      const tile = page.getByTestId(`tile-${id}`);
      const value = await tile.locator('.tile-value').textContent();
      const label = (await tile.locator('.tile-label').textContent()) ?? '';
      await tile.click();
      await expect(page.getByTestId('dataset')).toContainText(label);
      await expect(results.count).toContainText(new RegExp(`^${value} of `));
      await expect(results.jobs).toHaveCount(Math.min(25, Number(value)));
    }
    await page.getByTestId('restore-filters').click();
    await expect(results.empty).toBeVisible();
    await expect(page.getByTestId('dataset')).toHaveCount(0);
  });

  test('the applications behind a number open in the tracker', async ({ cv, profile, results, app, page, tracker }) => {
    await cv.useSample('software-tester');
    await profile.findJobs();
    await results.searchFinished();
    await results.job(0).status.selectOption({ label: 'Applied' });
    await results.job(1).status.selectOption({ label: 'Preparing application' });
    await app.open('Dashboard');
    await page.getByTestId('tile-sent').click();
    await expect(tracker.applications).toHaveCount(1);
    await expect(page.getByTestId('application-count')).toContainText('1 of 2 applications');
    await page.getByRole('button', { name: 'Show all' }).click();
    await expect(tracker.applications).toHaveCount(2);
  });
});
