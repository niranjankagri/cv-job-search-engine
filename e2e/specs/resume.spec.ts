import { readFileSync } from 'node:fs';
import { docxToText } from '../../src/cv/docx';
import { expect, test } from '../support/app-fixture';

test.describe('resume for a job', () => {
  test('from a job card: tailored, editable, downloaded as Word with the edits @mobile', async ({
    cv,
    profile,
    results,
    resume,
    boards,
    consoleErrors,
  }) => {
    await cv.useSample('software-tester');
    await profile.findJobs();
    await results.searchFinished();
    const searches = boards.requests.length;
    await results.job(0).resumeButton.click();

    await expect(resume.heading).toBeFocused();
    await expect(resume.preview).toContainText('Alex Morgan');
    await expect(resume.changes.first()).toBeVisible();
    await expect(resume.missingSkill('Kubernetes')).toBeVisible();
    await expect(resume.preview).not.toContainText('Kubernetes');

    await resume.field('Headline').fill('Lead QA & Test <Engineer>');
    await expect(resume.preview).toContainText('Lead QA & Test <Engineer>');

    const file = await resume.download('Download Word (.docx)');
    expect(file.suggestedFilename()).toBe('Alex-Morgan-Resume-Senior-QA-Automation-Engineer.docx');
    const text = await docxToText(new Uint8Array(readFileSync(await file.path())));
    expect(text).toContain('Lead QA & Test <Engineer>');
    expect(text).toContain('Senior QA Automation Engineer, Northwind Software (Pune)');
    // Written locally: no request was made for it, and the strict page policy blocked nothing.
    expect(boards.requests.length).toBe(searches);
    expect(consoleErrors).toEqual([]);
  });

  test('from a pasted description; a missing skill is added only when the user confirms it', async ({ cv, resume }) => {
    await cv.useSample('nurse');
    await resume.open();
    await resume.createFor('Ward Nurse', 'Infection control and Salesforce.');
    await expect(resume.preview).not.toContainText('Salesforce');
    const before = await resume.matchHeading.textContent();

    await resume.missingSkill('Salesforce').click();
    await expect(resume.preview).toContainText('Salesforce');
    await expect(resume.field('Skills')).toHaveValue(/Salesforce/);
    await expect(resume.matchHeading).not.toHaveText(before ?? '');
    await expect(resume.matchHeading).toBeFocused();
  });

  test('a job description first, then the CV: straight to the resume @mobile', async ({
    cv,
    resume,
    page,
    boards,
    consoleErrors,
  }) => {
    await cv.requestResume('Senior Nurse, Intensive Care\nPatient care, wound care and Salesforce.');
    await expect(page.getByTestId('status')).toContainText('Now choose your CV');
    await expect(cv.fileInput).toBeFocused();
    await cv.useSample('nurse');
    await expect(resume.heading).toBeFocused();
    await expect(resume.root).toContainText('For Senior Nurse, Intensive Care.');
    await expect(resume.preview).toContainText('Maria Jensen');
    await expect(resume.missingSkill('Salesforce')).toBeVisible();
    // Neither the CV nor the description left the page.
    expect(boards.requests).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('typing keeps the cursor; an emptied section leaves the document', async ({ cv, resume, page }) => {
    await cv.useSample('nurse');
    await resume.open();
    await resume.createFor('Nurse', 'Patient care');
    const education = resume.field('Education');
    await education.focus();
    await page.keyboard.press('Control+End');
    await page.keyboard.type(' (honours)');
    await expect(education).toBeFocused();
    await expect(resume.preview).toContainText('2012 - 2016 (honours)');
    await education.fill('');
    await expect(resume.preview).not.toContainText('Education');
    const file = await resume.download('Download text');
    expect(readFileSync(await file.path(), 'utf8')).not.toContain('EDUCATION');
  });

  test('printing shows the resume alone and names the PDF', async ({ cv, resume, page }) => {
    await page.evaluate(() => (window.print = () => document.body.setAttribute('data-printed', document.title)));
    await cv.useSample('nurse');
    await resume.open();
    await resume.createFor('Ward Nurse', 'Patient care');
    await resume.print();
    await expect(page.locator('body')).toHaveAttribute('data-printed', 'Maria-Jensen-Resume-Ward-Nurse');

    await page.emulateMedia({ media: 'print' });
    await expect(resume.preview).toBeVisible();
    for (const hidden of [resume.heading, resume.matchHeading, resume.field('Name'), page.getByTestId('privacy')])
      await expect(hidden).toBeHidden();
  });

  test('after a reload the job is kept while the CV is chosen again', async ({
    cv,
    profile,
    results,
    resume,
    page,
  }) => {
    await cv.useSample('nurse');
    await profile.findJobs();
    await results.job(0).saveButton.click();
    await page.reload();
    // The results are back without a new search.
    await results.job(0).resumeButton.click();
    await expect(resume.cvNeeded).toContainText('The resume for Clinical Nurse Educator');
    await resume.cvNeeded.getByRole('button', { name: 'Choose your CV' }).click();
    await cv.useSample('nurse');
    await expect(resume.root).toContainText('For Clinical Nurse Educator');
  });

  test('after a reload it asks for the CV again', async ({ cv, profile, resume, page }) => {
    await cv.useSample('nurse');
    await expect(profile.root).toBeVisible();
    await page.reload();
    await resume.open();
    await expect(resume.cvNeeded).toBeVisible();
  });
});
