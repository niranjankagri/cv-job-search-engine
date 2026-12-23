import { expect, test } from '../support/app-fixture';

/** Stands in for the browser's own model: names its task, or rewrites a letter with a claim of its own. */
const installModel = (): void => {
  const model = {
    availability: async () => 'available',
    create: async ({ initialPrompts }: { initialPrompts: { content: string }[] }) => ({
      prompt: async (input: string) => {
        const task = initialPrompts[0]?.content ?? '';
        if (task.startsWith('Improve'))
          return input.includes('PS') ? input.replace('PS', 'P.S.') : `${input} I know Kubernetes.`;
        return `Answer to: ${task.slice(0, 24)}`;
      },
    }),
  };
  Object.defineProperty(globalThis, 'LanguageModel', { value: model });
};

test('the optional language model helps on request, and its inventions are refused', async ({
  page,
  cv,
  profile,
  results,
  documents,
  settings,
  app,
  boards,
}) => {
  await page.addInitScript(installModel);
  await page.reload();
  await cv.useSample('software-tester');
  await profile.findJobs();
  await results.searchFinished();
  const job = results.job(0);
  await job.description.locator('summary').click();
  // Off until the user switches it on.
  await expect(job.root.getByTestId('assistant-analyse-job')).toHaveCount(0);

  await settings.open();
  await settings.root.getByLabel("Use the browser's own language model").check();
  await expect(page.getByTestId('assistant-state')).toContainText('Ready');
  await app.open('Discover Jobs');
  const requests = boards.requests.length;
  await job.root.getByRole('button', { name: 'Summarise this posting' }).click();
  await expect(job.root).toContainText('Answer to: Summarise this job');
  await job.why.locator('summary').click();
  await job.root.getByRole('button', { name: 'Compare the work with my profile' }).click();
  await expect(job.root).toContainText('Answer to: Compare the profile');

  await job.letterButton.click();
  const before = await documents.letterText.inputValue();
  const improve = documents.letter.getByRole('button', { name: 'Improve the wording' });
  await improve.click();
  await expect(documents.letter).toContainText('does not say (Kubernetes)');
  await expect(documents.letterText).toHaveValue(before);
  await documents.letterText.fill(`${before}\n\nPS thanks`);
  await improve.click();
  await documents.letter.getByRole('button', { name: 'Use this text' }).click();
  await expect(documents.letterText).toHaveValue(/P\.S\. thanks/);
  expect(boards.requests.length).toBe(requests);
});
