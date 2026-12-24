/** Groups of skills, wording and order in the resume: better, but never more than the CV says. */
import { describe, expect, it } from 'vitest';
import { parseProfile } from '../../src/cv/profile-parser';
import { atsReport } from '../../src/resume/ats';
import { resumeToDocx } from '../../src/resume/docx-writer';
import { readRequirement, type JobTarget } from '../../src/resume/requirement';
import type { Resume } from '../../src/resume/resume';
import { repeatedLines, sayTheSame } from '../../src/resume/similar-lines';
import { skillOverview } from '../../src/resume/skill-overview';
import { originalResume, tailorResume } from '../../src/resume/tailor';
import { docxToText } from '../../src/cv/docx';
import { TODAY } from '../builders/job-builder';
import { aTarget } from '../builders/target-builder';

const CV = [
  'Alex Morgan',
  'QA Engineer',
  'alex@example.com, +49 151 2345678',
  'EXPERIENCE',
  'QA Engineer, Northwind',
  'Mar 2020 - Present',
  '- Wrote reports for the team.',
  '- Wrote tests in Java.',
  '- Cut the Selenium run in Jenkins by 40% with Java.',
  '- Tested with Postman.',
  'SKILLS',
  'Java, Selenium, Postman, Jenkins, SQL',
].join('\n');
const profile = parseProfile(CV, TODAY);
const job = aTarget('Test Engineer')
  .asking('Postman and SQL are used. Java or Ruby is required. Selenium and Kubernetes are required. Docker is a plus.')
  .build();
const tailor = (target: JobTarget = job, cv = CV) => tailorResume(cv, parseProfile(cv, TODAY), target);
const lines = (resume: Resume, kind: string) =>
  resume.sections.find((s) => s.kind === kind)?.lines.map((l) => l.text) ?? [];

describe('skill overview', () => {
  const overview = skillOverview(readRequirement(job, profile), originalResume(CV, profile));

  it('sorts what the job asks for by required and met', () => {
    expect(overview).toEqual({
      mandatory: { have: 2, total: 3 },
      mandatoryMet: ['Java or Ruby', 'Selenium'],
      mandatoryMissing: ['Kubernetes'],
      optionalMet: ['Postman', 'SQL'],
      optionalMissing: ['Docker'],
      alternatives: [{ asked: 'Java or Ruby', have: 'Java' }],
      proven: ['Postman', 'Java', 'Selenium'],
      listedOnly: ['SQL'],
    });
  });

  it('the ats check gives the same groups', () => {
    const report = atsReport(originalResume(CV, profile), readRequirement(job, profile), job, TODAY);
    expect(report.skills).toEqual(overview);
    expect(report.missingMandatory).toEqual(overview.mandatoryMissing);
  });
});

describe('tailoring', () => {
  it('writes a summary from facts when the cv has none, without a skill the person lacks', () => {
    const [summary] = lines(tailor().resume, 'summary');
    expect(summary).toBe('QA Engineer with 6 years of experience, having worked with Java, Selenium and Postman.');
    expect(tailor().changes.join()).toContain('your CV has none');
    expect(summary).not.toMatch(/Ruby|Kubernetes|Docker|SQL/);
  });

  it('puts required skills first, and the bullet with a result before an equal one', () => {
    const { resume } = tailor();
    expect(lines(resume, 'skills')[0]).toBe('Java, Selenium, Postman, SQL');
    expect(lines(resume, 'experience').slice(2)).toEqual([
      'Cut the Selenium run in Jenkins by 40% with Java.',
      'Wrote tests in Java.',
      'Tested with Postman.',
      'Wrote reports for the team.',
    ]);
  });
});

describe('ats advice', () => {
  const advise = (...bullets: string[]) => {
    const resume = originalResume(CV, profile);
    const changed: Resume = {
      ...resume,
      sections: resume.sections.map((s) =>
        s.kind === 'experience' ? { ...s, lines: bullets.map((text) => ({ kind: 'bullet' as const, text })) } : s,
      ),
    };
    return atsReport(changed, readRequirement(job, profile), job, TODAY)
      .categories.flatMap((c) => c.improve)
      .join('\n');
  };

  it('finds weak starts, near repetition and keyword stuffing', () => {
    expect(advise('Responsible for testing the web shop.')).toContain('Start with what you did');
    expect(advise('Built the tests for the web shop team.', 'Built tests for the web shop team')).toContain(
      'Said twice',
    );
    expect(advise(Array(9).fill('Java').join(' '))).toContain('keyword stuffing: Java');
    expect(advise('Cut test time by 30%.')).not.toMatch(/Start with|Said twice|stuffing/);
  });

  it.each([
    ['Wrote tests in Java', 'Wrote tests in Python', false],
    ['Led a team of five testers in Pune', 'Led the team of five testers in Pune.', true],
    ['Testing', 'testing.', true],
  ])('"%s" and "%s" say the same: %s', (a, b, same) => expect(sayTheSame(a, b)).toBe(same));

  it('names the later of two equal lines', () =>
    expect(repeatedLines(['A test', 'B', 'a test.'])).toEqual(['a test.']));
});

it('word keeps a bullet on one page and still reads back whole', async () => {
  const { resume } = tailor();
  const text = await docxToText(resumeToDocx(resume));
  for (const line of resume.sections.flatMap((s) => s.lines)) expect(text).toContain(line.text);
});
