import type { Download, Locator, Page } from '@playwright/test';

/** Page object for Cover Letter and Interview Preparation. */
export class DocumentsPage {
  readonly letter: Locator;
  readonly letterText: Locator;
  readonly preview: Locator;
  readonly hints: Locator;
  readonly interview: Locator;

  constructor(private readonly page: Page) {
    this.letter = page.getByTestId('letter-step');
    this.letterText = page.locator('#letter-text');
    this.preview = page.getByTestId('resume-preview');
    this.hints = page.getByTestId('letter-hints');
    this.interview = page.getByTestId('interview-step');
  }

  /** Opens the facts of the letter, changes some and writes it again. */
  async rewrite(facts: { style?: string; motivation?: string; manager?: string }): Promise<void> {
    await this.page.getByTestId('letter-options').locator('summary').click();
    if (facts.style) await this.letter.getByLabel('Style').selectOption({ label: facts.style });
    if (facts.motivation) await this.letter.getByLabel(/^Why this job/).fill(facts.motivation);
    if (facts.manager) await this.letter.getByLabel('Hiring manager').fill(facts.manager);
    await this.page.getByTestId('write-letter').click();
  }

  async download(name: 'Download PDF' | 'Download Word (.docx)'): Promise<Download> {
    const download = this.page.waitForEvent('download');
    await this.letter.getByRole('button', { name }).click();
    return download;
  }

  questions(group: string): Locator {
    return this.page.getByTestId(`questions-${group}`).getByRole('listitem');
  }
}
