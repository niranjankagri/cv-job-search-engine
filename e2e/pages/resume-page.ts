import type { Download, Locator, Page } from '@playwright/test';

/** Page object for step 4: a resume for one job. */
export class ResumePage {
  readonly root: Locator;
  readonly heading: Locator;
  readonly preview: Locator;
  readonly changes: Locator;
  readonly matchHeading: Locator;
  readonly cvNeeded: Locator;

  constructor(private readonly page: Page) {
    this.root = page.getByTestId('resume-step');
    this.heading = this.root.getByRole('heading', { name: '4. Resume for a job' });
    this.preview = page.getByTestId('resume-preview');
    this.changes = page.getByTestId('changes').getByRole('listitem');
    this.matchHeading = page.locator('#match-heading');
    this.cvNeeded = page.getByTestId('cv-needed');
  }

  async open(): Promise<void> {
    await this.page.getByRole('button', { name: '4. Resume' }).click();
  }

  async createFor(title: string, description: string): Promise<void> {
    await this.root.getByLabel('Job title').fill(title);
    await this.root.getByLabel('What the job asks for').fill(description);
    await this.page.getByTestId('build-resume').click();
  }

  /** Editor box by its label: "Headline", or a section's heading such as "Skills". */
  field(label: string): Locator {
    return this.page.getByTestId('resume-editor').getByLabel(label, { exact: true });
  }

  /** Button for a skill the CV lacks. */
  missingSkill(name: string): Locator {
    return this.root.getByRole('button', { name: `I have ${name}: add it` });
  }

  async download(button: 'Download Word (.docx)' | 'Download text'): Promise<Download> {
    const download = this.page.waitForEvent('download');
    await this.root.getByRole('button', { name: button }).click();
    return download;
  }

  async print(): Promise<void> {
    await this.root.getByRole('button', { name: 'Print or save as PDF' }).click();
  }
}
