import type { Locator, Page } from '@playwright/test';

export type PageName =
  | 'Start'
  | 'Dashboard'
  | 'My Profile'
  | 'Discover Jobs'
  | 'Saved Jobs'
  | 'Application Tracker'
  | 'Resume Builder'
  | 'Cover Letter'
  | 'Interview Preparation'
  | 'Settings';

/** Page object for what surrounds every page: navigation, messages and dialogs. */
export class AppFrame {
  readonly nav: Locator;
  readonly menu: Locator;
  readonly status: Locator;
  readonly dialog: Locator;

  constructor(page: Page) {
    this.nav = page.getByRole('navigation', { name: 'Pages' });
    this.menu = this.nav.getByRole('button', { name: /^Pages, now/ });
    this.status = page.getByTestId('status');
    this.dialog = page.getByRole('dialog');
  }

  /** On a narrow screen the pages are behind a menu button. */
  async open(name: PageName): Promise<void> {
    if (await this.menu.isVisible()) await this.menu.click();
    await this.nav.getByRole('link', { name }).click();
  }

  async confirm(answer: string): Promise<void> {
    await this.dialog.getByRole('button', { name: answer, exact: true }).click();
  }
}
