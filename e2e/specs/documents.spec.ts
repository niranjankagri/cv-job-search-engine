import { readFileSync } from 'node:fs';
import { docxToText } from '../../src/cv/docx';
import { expect, test } from '../support/app-fixture';

test.describe('resume builder', () => {
  test('sections move, hide and come back with undo; the PDF is a real file @browsers', async ({
    cv,
    resume,
    page,
    consoleErrors,
  }) => {
    await cv.useSample('nurse');
    await resume.open();
    await resume.root.getByRole('button', { name: 'Open my master resume' }).click();
    const headings = () => resume.preview.locator('h4').allTextContents();
    const before = await headings();
    await resume.root.getByRole('button', { name: `Move ${before[1]} up` }).click();
    expect((await headings()).slice(0, 2)).toEqual([before[1], before[0]]);
    await resume.root.getByRole('button', { name: `Hide ${before[1]}` }).click();
    expect(await headings()).not.toContain(before[1]);
    await resume.root.getByRole('button', { name: 'Undo' }).click();
    await resume.root.getByRole('button', { name: 'Undo' }).click();
    expect(await headings()).toEqual(before);
    await resume.root.getByRole('button', { name: 'Redo' }).click();
    expect((await headings())[0]).toBe(before[1]);

    await resume.root.getByLabel('Look').selectOption({ label: 'Senior leadership' });
    await expect(resume.preview).toHaveAttribute('data-template', 'leadership');
    const pdf = await resume.download('Download PDF');
    expect(pdf.suggestedFilename()).toBe('Maria-Jensen-Resume.pdf');
    const path = await pdf.path();
    expect(readFileSync(path).subarray(0, 5).toString()).toBe('%PDF-');
    // Its text can be read again, by this very page.
    const copy = test.info().outputPath('resume.pdf');
    await pdf.saveAs(copy);
    await page.goto('./#/start');
    await cv.upload(copy);
    await expect(page.getByTestId('profile-step')).toContainText("Read from Maria Jensen's CV");
    expect(consoleErrors).toEqual([]);
  });

  test('a name from any European alphabet goes into the PDF and can be read back', async ({ cv, resume, page }) => {
    await cv.useSample('nurse');
    await resume.open();
    await resume.root.getByRole('button', { name: 'Open my master resume' }).click();
    await resume.root.getByLabel('Name', { exact: true }).fill('Łucja Dvořáková');
    const copy = test.info().outputPath('resume.pdf');
    await (await resume.download('Download PDF')).saveAs(copy);
    await page.goto('./#/start');
    await cv.upload(copy);
    await expect(page.getByTestId('profile-step')).toContainText("Read from Łucja Dvořáková's CV");
  });

  test('edits are kept as a version when the resume is built again', async ({ cv, resume, page }) => {
    await cv.useSample('nurse');
    await resume.open();
    await resume.createFor('Ward Nurse', 'Patient care');
    await resume.field('Headline').fill('My own headline');
    await resume.root.getByText('Job description, or use another job').click();
    await page.getByTestId('build-resume').click();
    await expect(resume.preview).not.toContainText('My own headline');
    await expect(page.getByTestId('status')).toContainText('Your edits were kept as');
    await page.getByTestId('versions').locator('summary').click();
    await page.getByRole('button', { name: /^Open Ward Nurse/ }).click();
    await expect(resume.preview).toContainText('My own headline');
  });

  test('the check and the comparison follow the text', async ({ cv, resume, page }) => {
    await cv.useSample('nurse');
    await resume.open();
    await resume.createFor('Ward Nurse', 'Required: patient care, infection control and Salesforce.');
    await page.getByTestId('ats').locator('summary').click();
    const score = page.getByTestId('ats-score');
    const before = Number.parseInt((await score.textContent()) ?? '', 10);
    await resume.missingSkill('Salesforce').click();
    await expect.poll(async () => Number.parseInt((await score.textContent()) ?? '', 10)).toBeGreaterThan(before);
    await page.getByTestId('compare').locator('summary').click();
    await resume.field('Headline').press('End');
    const education = resume.field('Education');
    await education.fill(`${await education.inputValue()}\n- A line of my own`);
    await expect(page.getByTestId('comparison').locator('li.added')).toContainText(['A line of my own']);
  });

  test('documents are gone after a reload unless the user keeps them @browsers', async ({ cv, resume, page }) => {
    await cv.useSample('nurse');
    await resume.open();
    await resume.createFor('Ward Nurse', 'Patient care');
    await page.reload();
    await expect(resume.cvNeeded).toBeVisible();

    await resume.cvNeeded.getByRole('button', { name: 'Choose your CV' }).click();
    await cv.useSample('nurse');
    await resume.open();
    await resume.createFor('Ward Nurse', 'Patient care');
    await page.getByTestId('versions').locator('summary').click();
    await page.getByRole('button', { name: 'Keep my documents in this browser' }).click();
    await resume.field('Headline').fill('Kept headline');
    await expect(resume.preview).toContainText('Kept headline');
    await page.reload();
    await expect(resume.preview).toContainText('Kept headline');
  });
});

test.describe('cover letter and interview', () => {
  test('a letter from facts, rewritten in another style, downloaded as Word @mobile @browsers', async ({
    cv,
    profile,
    results,
    documents,
    boards,
    consoleErrors,
  }) => {
    await cv.useSample('software-tester');
    await profile.findJobs();
    await results.searchFinished();
    const requests = boards.requests.length;
    await results.job(0).letterButton.click();
    await expect(documents.letterText).toHaveValue(/Senior QA Automation Engineer/);
    await expect(documents.letterText).not.toHaveValue(/Kubernetes/);
    await expect(documents.hints).toContainText('Kubernetes');

    await documents.rewrite({ style: 'Concise', manager: 'Dr. Lee', motivation: 'I use your product every day' });
    await expect(documents.letterText).toHaveValue(/Dear Dr\. Lee/);
    await expect(documents.letterText).toHaveValue(/I use your product every day\./);
    await documents.letterText.fill(`${await documents.letterText.inputValue()}\n\nPS: thank you`);
    await expect(documents.preview).toContainText('PS: thank you');
    const file = await documents.download('Download Word (.docx)');
    expect(await docxToText(new Uint8Array(readFileSync(await file.path())))).toContain('PS: thank you');
    expect(boards.requests.length).toBe(requests);
    expect(consoleErrors).toEqual([]);
  });

  test('questions follow the chosen job; notes and checklist are kept for it', async ({
    cv,
    profile,
    results,
    documents,
    app,
    page,
  }) => {
    await cv.useSample('software-tester');
    await profile.findJobs();
    await results.job(0).saveButton.click();
    await app.open('Interview Preparation');
    await documents.interview
      .getByLabel('Prepare for')
      .selectOption({ label: 'Senior QA Automation Engineer, Brightpath Labs' });
    await expect(documents.questions('missing')).toContainText(['Kubernetes']);
    await documents.interview.getByLabel('Your notes').fill('Mention the 900 tests');
    await page.getByTestId('checklist').getByRole('checkbox').first().check();
    await page.reload();
    await documents.interview
      .getByLabel('Prepare for')
      .selectOption({ label: 'Senior QA Automation Engineer, Brightpath Labs' });
    await expect(documents.interview.getByLabel('Your notes')).toHaveValue('Mention the 900 tests');
    await expect(page.getByTestId('checklist').getByRole('checkbox').first()).toBeChecked();
  });
});
