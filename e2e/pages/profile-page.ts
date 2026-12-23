import type { Locator, Page } from '@playwright/test';

/** Page object for My Profile: the profile read from the CV. */
export class ProfilePage {
  readonly root: Locator;
  readonly heading: Locator;
  readonly country: Locator;

  constructor(private readonly page: Page) {
    this.root = page.getByTestId('profile-step');
    this.heading = this.root.getByRole('heading', { name: 'My profile' });
    // exact: "On-site in my country" is a label too.
    this.country = this.root.getByLabel('Country', { exact: true });
  }

  /** The chips of one list: "titles", "skills", "languages" or "exclude". */
  chips(list: 'titles' | 'skills' | 'languages' | 'exclude'): Locator {
    return this.page.getByTestId(list).locator('.chip');
  }

  chip(list: 'titles' | 'skills' | 'languages' | 'exclude', text: string): Locator {
    return this.page.getByTestId(list).locator(`.chip[data-chip="${text}"]`);
  }

  async chipTexts(list: 'titles' | 'skills' | 'languages' | 'exclude'): Promise<string[]> {
    return this.chips(list).evaluateAll((chips) => chips.map((c) => c.getAttribute('data-chip') ?? ''));
  }

  async add(list: 'titles' | 'skills' | 'languages' | 'exclude', text: string): Promise<void> {
    const input = this.page.locator(`#${list}-input`);
    await input.fill(text);
    await input.press('Enter');
  }

  async remove(list: 'titles' | 'skills' | 'languages' | 'exclude', text: string): Promise<void> {
    await this.page
      .getByTestId(list)
      .getByRole('button', { name: `Remove ${text}` })
      .click();
  }

  async setPreference(
    name: 'Remote' | 'On-site in my country' | 'Hybrid in my country' | 'Open to relocating abroad',
    on: boolean,
  ): Promise<void> {
    await this.root.getByLabel(name, { exact: true }).setChecked(on);
  }

  async setCountry(name: string): Promise<void> {
    await this.country.selectOption({ label: name });
  }

  async findJobs(): Promise<void> {
    await this.page.getByTestId('find-jobs').click();
  }
}
