import { expect, test } from '../support/app-fixture';

test.describe('from CV to ranked jobs', () => {
  test('software tester: profile from the CV, QA jobs first, each with score and reasons @mobile @browsers', async ({
    cv,
    profile,
    results,
    consoleErrors,
  }) => {
    await cv.useSample('software-tester');

    await expect(profile.heading).toBeFocused();
    expect((await profile.chipTexts('titles')).slice(0, 2)).toEqual(['QA Automation Engineer', 'Automation Engineer']);
    await expect(profile.chip('skills', 'Playwright')).toHaveClass(/core/);
    await expect(profile.country).toHaveValue('IN');

    await profile.findJobs();
    const best = results.job(0);
    await expect(best.title).toHaveText('Senior QA Automation Engineer');
    expect(await best.scoreValue()).toBeGreaterThanOrEqual(70);
    await expect(best.verdict).toHaveText('Strong match');
    await expect(best.reasons.first()).toContainText('skills it names are yours');
    expect(await best.matchedSkills.allTextContents()).toEqual(expect.arrayContaining(['Playwright', 'TypeScript']));
    expect(await best.missingSkills.allTextContents()).toEqual(['Kubernetes']);
    await expect(best.viewLink).toHaveAttribute(
      'href',
      'https://remotive.com/remote-jobs/qa/senior-qa-automation-engineer-9100001',
    );
    await expect(best.viewLink).toHaveAttribute('rel', 'noopener noreferrer');
    expect(consoleErrors).toEqual([]);
  });

  test('jobs not open to the person are hidden until asked for, and say why', async ({ cv, profile, results }) => {
    await cv.useSample('software-tester');
    await profile.findJobs();
    expect(await results.titles()).not.toContain('Test Automation Engineer (Cypress)');

    await results.check('Also jobs not open to me');
    const usOnly = results.jobTitled('Test Automation Engineer (Cypress)');
    await expect(usOnly.verdict).toHaveText('Not open to you');
    await expect(usOnly.reasons.first()).toHaveText('!Remote only for United States, you live in India');
  });

  test('nurse: a non-IT CV gets the nursing job open to Europe first', async ({ cv, profile, results }) => {
    await cv.useSample('nurse');
    expect(await profile.chipTexts('languages')).toEqual(['Danish native', 'English C1', 'German A1']);
    await profile.findJobs();
    await expect(results.job(0).title).toHaveText('Clinical Nurse Educator');
  });

  test('a German-language posting is marked for someone with German B1', async ({ cv, profile, results }) => {
    await cv.useSample('marketing-manager');
    await profile.findJobs();
    await results.setMinScore(0);
    const german = results.jobTitled('Digital Marketing Manager (m/w/d)');
    await expect(german.reasons.first()).toHaveText('!The posting is written in German');
  });
});

test.describe('reading CV files', () => {
  for (const file of ['marketing-manager.pdf', 'marketing-manager.docx']) {
    test(`reads ${file} in the browser`, async ({ cv, profile, page, boards }) => {
      await cv.upload(`tests/fixtures/cv/${file}`);
      await expect(profile.root).toContainText("Read from Sam Okafor's CV");
      expect(await profile.chipTexts('titles')).toEqual(['Digital Marketing Manager', 'Marketing Specialist']);
      expect(await profile.chipTexts('skills')).toContain('Canva');
      await expect(page.locator('#city')).toHaveValue('Berlin');
      // The CV was read locally: no request carried it anywhere.
      expect(boards.requests).toEqual([]);
    });
  }

  test('pasted text works, and an unsupported file is explained', async ({ cv, profile, page }) => {
    await cv.upload('package.json');
    await expect(page.getByTestId('status')).toHaveText('"package.json" is not a PDF, Word (.docx) or text file');
    await cv.paste('Chris Doe\nBarista\nLisbon\nI make coffee and run the POS since 2022.');
    expect(await profile.chipTexts('titles')).toEqual(['Barista']);
  });
});
