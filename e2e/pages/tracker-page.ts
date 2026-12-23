import type { Download, Locator, Page } from '@playwright/test';

/** Page object for the Application Tracker and the dialog of one application. */
export class TrackerPage {
  readonly root: Locator;
  readonly applications: Locator;
  readonly dialog: Locator;
  readonly reminders: Locator;

  constructor(private readonly page: Page) {
    this.root = page.getByTestId('tracker-step');
    this.applications = this.root.getByTestId('application');
    this.dialog = page.getByRole('dialog');
    this.reminders = page.getByTestId('reminders');
  }

  application(title: string): Locator {
    return this.applications.filter({ hasText: title });
  }

  column(name: string): Locator {
    return this.page
      .getByTestId('board')
      .locator('section')
      .filter({ has: this.page.getByRole('heading', { name }) });
  }

  async show(view: 'Table' | 'Board'): Promise<void> {
    await this.root.getByRole('button', { name: view, exact: true }).click();
  }

  async openApplication(title: string): Promise<void> {
    await this.root.getByRole('button', { name: `Open ${title}` }).click();
  }

  async add(entry: { title: string; company: string; status?: string }): Promise<void> {
    await this.root.getByTestId('add-application').click();
    await this.dialog.getByLabel('Job title').fill(entry.title);
    await this.dialog.getByLabel('Company').fill(entry.company);
    if (entry.status) await this.dialog.getByLabel('Status').selectOption({ label: entry.status });
    await this.dialog.getByRole('button', { name: 'Add', exact: true }).click();
  }

  async export(kind: 'CSV' | 'Excel'): Promise<Download> {
    const download = this.page.waitForEvent('download');
    await this.root.getByRole('button', { name: `Export ${kind}` }).click();
    return download;
  }
}
