import type { Locator, Page } from '@playwright/test';

/** Page object for step 1: choosing, pasting or sampling a CV. */
export class CvPage {
  readonly root: Locator;
  readonly fileInput: Locator;
  readonly pasteBox: Locator;

  constructor(private readonly page: Page) {
    this.root = page.getByTestId('cv-step');
    this.fileInput = page.locator('#cv-file');
    this.pasteBox = page.getByLabel('CV text');
  }

  async open(): Promise<void> {
    await this.page.goto('./');
  }

  async useSample(id: 'software-tester' | 'nurse' | 'marketing-manager'): Promise<void> {
    await this.root.locator(`[data-sample="${id}"]`).click();
  }

  async upload(path: string): Promise<void> {
    await this.fileInput.setInputFiles(path);
  }

  async paste(text: string): Promise<void> {
    await this.pasteBox.fill(text);
    await this.root.getByRole('button', { name: 'Read this text' }).click();
  }
}
