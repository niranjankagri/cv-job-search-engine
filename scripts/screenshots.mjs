// README screenshots from the running preview (npm run build && npm run preview), against the REAL job boards:
//   node scripts/screenshots.mjs [baseUrl]
// Writes docs/images/*.png and prints the top results, so the README shows a real search. The CV is the fictional
// sample "Marketing manager (Germany)", and the applications on the dashboard are made by this script.
import { chromium } from '@playwright/test';

const base = process.argv[2] ?? 'http://localhost:5180/';
const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 1360, height: 1000 },
  deviceScaleFactor: 1,
  reducedMotion: 'reduce',
});
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(e.message));

const shot = async (name) => {
  // Messages float above the page; they are not what the picture is about.
  await page.evaluate(() => document.querySelector('.status')?.classList.add('gone'));
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `docs/images/${name}.png` });
};
const open = (name) => page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name }).click();
const job = (index) => page.locator('[data-testid="job"]').nth(index);

await page.goto(base);
await shot('start');
await page.locator('[data-sample="marketing-manager"]').click();
await page.getByTestId('profile-step').waitFor();
await shot('profile');
await page.getByTestId('find-jobs').click();
await job(2).waitFor({ timeout: 60_000 });
await page.getByTestId('stop-search').waitFor({ state: 'detached', timeout: 60_000 });
await shot('jobs');

for (const index of [0, 1, 2])
  await job(index)
    .getByRole('button', { name: /^Compare / })
    .click();
await page.getByTestId('open-comparison').click();
await page.getByTestId('job-comparison').waitFor();
await shot('compare');
await page.keyboard.press('Escape');
await page.getByRole('dialog').waitFor({ state: 'detached' });

const count = await page.getByTestId('result-count').textContent();
const top = await page
  .locator('[data-testid="job"]')
  .evaluateAll((jobs) =>
    jobs.slice(0, 8).map((j) => `${j.querySelector('.number')?.textContent} ${j.querySelector('h3')?.textContent}`),
  );
for (const [i, status] of ['Applied', 'Interview scheduled', 'Preparing application'].entries())
  await job(i)
    .getByLabel(/^Application status of /)
    .selectOption({ label: status });
await open('Dashboard');
await shot('dashboard');
await open('Application Tracker');
await page.getByRole('button', { name: 'Board', exact: true }).click();
await shot('tracker');
await open('Discover Jobs');
await job(0)
  .getByRole('button', { name: /^Create resume/ })
  .click();
await page.getByTestId('resume-preview').waitFor();
await shot('resume');
await page.getByRole('button', { name: 'Write a cover letter' }).click();
await page.locator('#letter-text').waitFor();
await shot('letter');
await open('Interview Preparation');
await shot('interview');

await page.setViewportSize({ width: 412, height: 900 });
await page.emulateMedia({ colorScheme: 'dark' });
await page.getByRole('button', { name: /^Pages, now/ }).click();
await open('Discover Jobs');
await shot('phone');
console.log({ count, errors });
console.log(top.join('\n'));
await browser.close();
