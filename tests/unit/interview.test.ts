import { describe, expect, it } from 'vitest';
import { parseProfile } from '../../src/cv/profile-parser';
import { prepareInterview, STAR } from '../../src/interview/preparation';
import { sampleCv } from '../builders/fixtures';
import { TODAY } from '../builders/job-builder';
import { aTarget } from '../builders/target-builder';

const cvText = sampleCv('software-tester');
const profile = parseProfile(cvText, TODAY);
const target = aTarget('QA Lead')
  .asking('Requirements:\n- Playwright and TypeScript\n- Kubernetes\nYou lead a team.')
  .build();

describe('interview preparation', () => {
  const prepared = prepareInterview(profile, target, cvText, TODAY);
  const group = (id: string) => prepared.groups.find((g) => g.id === id);

  it('asks about the job\u2019s skills and shows the CV line that belongs to them', () => {
    const playwright = group('technical')?.questions.find((q) => q.text.includes('Playwright'));
    expect(playwright?.fromYourCv).toContain('Built a Playwright and TypeScript framework');
    expect(group('missing')?.questions.map((q) => q.text)).toEqual(['What is your experience with Kubernetes?']);
  });

  it('every quoted line is really in the CV', () => {
    for (const { fromYourCv } of prepared.groups.flatMap((g) => g.questions))
      if (fromYourCv) expect(cvText.replace(/\s+/g, ' ')).toContain(fromYourCv.replace(/\s+/g, ' '));
  });

  it('leadership and system design only where they belong', () => {
    expect(group('leadership')).toBeDefined();
    expect(group('design')).toBeDefined();
    const nurseText = sampleCv('nurse');
    const nurse = { ...parseProfile(nurseText, TODAY), level: 'mid' as const };
    const ward = prepareInterview(nurse, aTarget('Ward Nurse').asking('Patient care').build(), nurseText, TODAY);
    expect(ward.groups.map((g) => g.id)).not.toContain('design');
    expect(ward.groups.map((g) => g.id)).not.toContain('leadership');
    const asked = ward.groups.find((g) => g.id === 'technical')?.questions.map((q) => q.text);
    expect(asked?.join('\n')).toMatch(/patient care/i);
  });

  it('works without a job and without the CV text', () => {
    const general = prepareInterview(profile, { title: '', company: '', text: '' }, undefined, TODAY);
    expect(general.groups.find((g) => g.id === 'technical')?.questions.length).toBeGreaterThan(0);
    expect(general.groups.flatMap((g) => g.questions).some((q) => q.fromYourCv)).toBe(false);
    expect(STAR.map(([name]) => name)).toEqual(['Situation', 'Task', 'Action', 'Result']);
  });
});
