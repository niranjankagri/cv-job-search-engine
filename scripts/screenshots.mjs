// README screenshots from the running preview (npm run build && npm run preview), against the REAL job boards:
//   node scripts/screenshots.mjs [baseUrl]
// Writes docs/images/{cv,profile,results,resume}.png and prints the top results, so the README shows a real search.
import { chromium } from '@playwright/test';

const base = process.argv[2] ?? 'http://localhost:5180/';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1100, height: 1150 }, deviceScaleFactor: 1 });
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(e.message));

await page.goto(base);
await page.screenshot({ path: 'docs/images/cv.png' });
await page.locator('[data-sample="marketing-manager"]').click();
await page.getByTestId('profile-step').waitFor();
await page.screenshot({ path: 'docs/images/profile.png', fullPage: true });
await page.getByTestId('find-jobs').click();
await page.getByTestId('results-step').waitFor({ timeout: 60_000 });
await page.locator('[data-testid="job"]').first().waitFor({ timeout: 60_000 });
await page.screenshot({ path: 'docs/images/results.png' });

const status = await page.getByTestId('status').textContent();
const count = await page.getByTestId('result-count').textContent();
const top = await page
  .locator('[data-testid="job"]')
  .evaluateAll((jobs) =>
    jobs
      .slice(0, 8)
      .map(
        (j) =>
          `${j.querySelector('.number')?.textContent} ${j.querySelector('h3')?.textContent} | ${j.querySelector('.facts')?.textContent}`,
      ),
  );
await page
  .locator('[data-testid="job"]')
  .first()
  .getByRole('button', { name: /^Create resume/ })
  .click();
await page.getByTestId('resume-preview').waitFor();
await page.screenshot({ path: 'docs/images/resume.png' });
console.log({ status, count, errors });
console.log(top.join('\n'));
await browser.close();
