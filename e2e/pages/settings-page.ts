import type { Download, Locator, Page } from '@playwright/test';
import { AppFrame } from './app-frame';

/** Page object for Settings: look, weights, privacy, backup. */
export class SettingsPage {
  readonly root: Locator;

  constructor(private readonly page: Page) {
    this.root = page.getByTestId('settings-step');
  }

  async open(): Promise<void> {
    await new AppFrame(this.page).open('Settings');
  }

  async forgetEverything(answer: 'Cancel' | 'Forget everything'): Promise<void> {
    await this.open();
    await this.page.getByTestId('forget-all').click();
    await new AppFrame(this.page).confirm(answer);
  }

  async backup(): Promise<Download> {
    const download = this.page.waitForEvent('download');
    await this.root.getByRole('button', { name: 'Download a backup' }).click();
    return download;
  }

  async restore(path: string): Promise<void> {
    await this.page.locator('#backup-file').setInputFiles(path);
    await new AppFrame(this.page).confirm('Restore');
  }

  async setWeight(name: string, value: number): Promise<void> {
    await this.root.getByLabel(name, { exact: true }).fill(String(value));
  }
}
