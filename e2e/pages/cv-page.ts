import type { Locator, Page } from '@playwright/test';

/** Page object for the start page: choosing, pasting or sampling a CV. */
export class CvPage {
  readonly root: Locator;
  readonly fileInput: Locator;
  readonly pasteBox: Locator;
  readonly jobBox: Locator;

  constructor(private readonly page: Page) {
    this.root = page.getByTestId('cv-step');
    this.fileInput = page.locator('#cv-file');
    this.pasteBox = page.getByLabel('CV text');
    this.jobBox = page.getByLabel('Job description (optional)');
  }

  async open(): Promise<void> {
    await this.page.goto('./');
  }

  /** Ends when the sample was read: the app then opens the next page by itself. */
  async useSample(id: 'software-tester' | 'nurse' | 'marketing-manager'): Promise<void> {
    await this.root.locator(`[data-sample="${id}"]`).click();
    await this.root.waitFor({ state: 'detached' });
  }

  async upload(path: string): Promise<void> {
    await this.fileInput.setInputFiles(path);
  }

  /** Resume from a pasted job description, asked for before the CV is given. */
  async requestResume(description: string): Promise<void> {
    await this.jobBox.fill(description);
    await this.page.getByTestId('request-resume').click();
  }

  async paste(text: string): Promise<void> {
    await this.pasteBox.fill(text);
    await this.root.getByRole('button', { name: 'Read this text' }).click();
  }
}
