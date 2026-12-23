import { describe, expect, it } from 'vitest';
import { docxToText } from '../../src/cv/docx';
import { parseProfile } from '../../src/cv/profile-parser';
import { splitSections } from '../../src/cv/sections';
import { experienceLines, plainLines } from '../../src/cv/cv-lines';
import { escapeXml, resumeToDocx } from '../../src/resume/docx-writer';
import { guessTitle, matchReport, type JobTarget } from '../../src/resume/requirement';
import {
  linesToText,
  resumeFileName,
  resumeToText,
  textToLines,
  type Resume,
  type ResumeLine,
} from '../../src/resume/resume';
import { tailorResume } from '../../src/resume/tailor';
import { crc32 } from '../../src/resume/zip';
import { sampleCv } from '../builders/fixtures';
import { TODAY } from '../builders/job-builder';
import { aTarget } from '../builders/target-builder';

const tailor = (cv: string, target: JobTarget) => tailorResume(cv, parseProfile(cv, TODAY), target);
const lines = (resume: Resume, kind: string) =>
  resume.sections.find((s) => s.kind === kind)?.lines.map((l) => l.text) ?? [];
const kinds = (list: readonly ResumeLine[]) => list.map((l) => `${l.kind}: ${l.text}`);
const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

describe('experience section -> titles, dates, bullets', () => {
  it('title above dates, marked bullets', () => {
    expect(
      kinds(
        experienceLines([
          'Nurse, City Hospital',
          '2019 - present',
          '* Patient care',
          '* Wound care',
          'Carer',
          '2016 - 2019',
          '* Elderly care',
        ]),
      ),
    ).toEqual([
      'entry: Nurse, City Hospital',
      'detail: 2019 - present',
      'bullet: Patient care',
      'bullet: Wound care',
      'entry: Carer',
      'detail: 2016 - 2019',
      'bullet: Elderly care',
    ]);
  });

  it('company and role on two lines above the dates', () => {
    expect(
      kinds(
        experienceLines([
          'Acme GmbH',
          'QA Engineer',
          '2019 - 2020',
          '- Testing.',
          'Other Ltd',
          'Tester',
          '2017 - 2018',
          '- More testing.',
        ]),
      ),
    ).toEqual([
      'entry: Acme GmbH',
      'entry: QA Engineer',
      'detail: 2019 - 2020',
      'bullet: Testing.',
      'entry: Other Ltd',
      'entry: Tester',
      'detail: 2017 - 2018',
      'bullet: More testing.',
    ]);
  });

  it('dates in the title line, and dates above the title', () => {
    expect(kinds(experienceLines(['QA Engineer, Acme, 2019 - 2020', '- Testing']))).toEqual([
      'entry: QA Engineer, Acme, 2019 - 2020',
      'bullet: Testing',
    ]);
    expect(kinds(experienceLines(['2019 - present', 'Nurse', '- Care', '2016 - 2019', 'Carer', '- Help']))).toEqual([
      'detail: 2019 - present',
      'entry: Nurse',
      'bullet: Care',
      'detail: 2016 - 2019',
      'entry: Carer',
      'bullet: Help',
    ]);
  });

  it('without bullet signs every line under a job is an item', () => {
    expect(
      kinds(experienceLines(['Marketer - Kite Labs', '01/2019 - 03/2022', 'Ran campaigns.', 'Wrote copy.'])),
    ).toEqual([
      'entry: Marketer - Kite Labs',
      'detail: 01/2019 - 03/2022',
      'bullet: Ran campaigns.',
      'bullet: Wrote copy.',
    ]);
  });

  it('joins a bullet the PDF broke over two lines', () => {
    const long = '- Built a Playwright and TypeScript framework for three web applications and their';
    expect(kinds(plainLines([long, 'Jenkins pipelines', '- Next', 'lower case goes on']))).toEqual([
      `bullet: ${long.slice(2)} Jenkins pipelines`,
      'bullet: Next lower case goes on',
    ]);
  });

  it('a date range inside a bullet does not start a job; no dates at all keeps the lines as they are', () => {
    expect(
      kinds(experienceLines(['Nurse', '2019 - present', '- Led the 2020 - 2021 vaccination programme']))[2],
    ).toMatch(/^bullet/);
    expect(kinds(experienceLines(['Freelance work', '- Logos']))).toEqual(['text: Freelance work', 'bullet: Logos']);
  });
});

describe('tailoring', () => {
  const cv = sampleCv('software-tester');
  const target = aTarget('QA Engineer').asking('We use Docker, Kubernetes, Postman and Java.').build();

  it('puts matching skills first, in the order of the job', () => {
    const [matching, others] = lines(tailor(cv, target).resume, 'skills');
    expect(matching?.split(', ').slice(-3)).toEqual(['Docker', 'Postman', 'Java']);
    expect(others).toContain('Playwright');
  });

  it('moves the closest bullets up inside their own job; jobs and dates keep their order', () => {
    const experience = lines(tailor(cv, target).resume, 'experience');
    expect(experience.slice(0, 3)).toEqual([
      'Senior QA Automation Engineer, Northwind Software (Pune)',
      'Mar 2021 - Present',
      'API testing with REST Assured and Postman; contract tests with Pact.',
    ]);
    expect(experience.filter((l) => /\d{4} - /.test(l))).toEqual([
      'Mar 2021 - Present',
      'Jun 2018 - Feb 2021',
      'Jul 2016 - May 2018',
    ]);
  });

  it.each(['software-tester', 'nurse', 'marketing-manager'] as const)(
    '%s: loses no experience line and invents no word',
    (name) => {
      const text = sampleCv(name);
      const greedy = aTarget('Chief Rocket Scientist')
        .asking('Kubernetes, Salesforce, Figma, welding, Rust, SAP, 15+ years of experience, HubSpot')
        .build();
      const { resume, requirement } = tailor(text, greedy);
      // Every experience line of the CV is still there ...
      const section = splitSections(text).find((s) => s.kind === 'experience');
      const kept = lines(resume, 'experience').join(' ');
      for (const line of section?.lines ?? []) expect(kept).toContain(line.replace(/^[-*]\s+/, ''));
      // ... and each word of the resume comes from the CV, or is one of the app's own fixed words.
      const allowed = new Set([
        ...words(text),
        ...words('Skills Languages Relevant skills for this role native A1 A2 B1 C1'),
      ]);
      expect(words(resumeToText(resume)).filter((w) => !allowed.has(w))).toEqual([]);
      expect(matchReport(requirement, resume).missing.map((s) => s.label)).toEqual(
        expect.arrayContaining(['Kubernetes', 'Salesforce', 'Rust']),
      );
    },
  );

  it("uses the CV's own words for a skill, never the dictionary's group name", () => {
    const { resume } = tailor(sampleCv('marketing-manager'), aTarget().asking('Google Ads and HubSpot').build());
    const [matching, others] = lines(resume, 'skills');
    expect(matching).toMatch(/^Google Ads, .*HubSpot$/);
    expect(others?.match(/Looker/g)).toHaveLength(1);
  });

  it('headline: one of the own titles when the job names it, otherwise unchanged', () => {
    expect(tailor(cv, aTarget('Software Tester (m/f/d)').build()).resume.headline).toBe('Software Tester');
    expect(tailor(cv, aTarget('Senior QA Automation Engineer').build()).resume.headline).toBe(
      'Senior QA Automation Engineer',
    );
    const other = tailor(cv, aTarget('Registered Nurse').build());
    expect(other.resume.headline).toBe('Senior QA Automation Engineer');
    expect(other.changes.join()).not.toContain('Headline');
  });

  it('keeps contact lines, education, certifications and other sections', () => {
    const { resume } = tailor(`${sampleCv('nurse')}\nVolunteering\nRed Cross, 2015\n`, aTarget().build());
    expect(resume.contact).toEqual(['Copenhagen, Denmark', 'maria.jensen@example.com']);
    expect(resume.sections.map((s) => s.heading)).toEqual([
      'Profile',
      'Skills',
      'Experience',
      'Certifications',
      'Education',
      'Languages',
      'Volunteering',
    ]);
  });

  it('writes no English sentence into a German CV and keeps its headings', () => {
    const german = `Max Muster\nTester\n\nProfil\n${'Ich arbeite mit dem Team und der Abteilung für die Qualität, wir sind nicht nur Tester. '.repeat(4)}\n\nBerufserfahrung\nTester, Firma\n2019 - heute\n- Docker und Java`;
    const { resume } = tailor(german, aTarget('Tester').asking('Docker').build());
    expect(resumeToText(resume)).not.toContain('Relevant skills');
    expect(resume.sections.map((s) => s.heading)).toContain('Berufserfahrung');
  });

  it('a CV with no name or sections still gives a document', () => {
    const { resume } = tailor('barista in lisbon, coffee and POS since 2022', aTarget('Barista').asking('POS').build());
    expect(resumeToText(resume)).toContain('POS');
  });
});

describe('skill groups in the skills section', () => {
  it('a line "Languages: Java, SQL" under Skills is not the spoken languages', () => {
    const sections = splitSections('Jo Roe\nSkills\nTools: Git\nLanguages: Java, SQL\nLanguages: English, Hindi');
    expect(sections.filter((s) => s.kind === 'languages').map((s) => s.lines)).toEqual([['English, Hindi']]);
  });
});

describe('match report', () => {
  it('tells proven, only listed, missing, and other wording apart', () => {
    const cv =
      'Jo Roe\nQA Engineer\n\nExperience\nQA Engineer, Acme\n2019 - present\n- Docker and HubSpot\n\nSkills\nPython';
    const { resume, requirement } = tailor(
      cv,
      aTarget('Role').asking('Docker, Python, Kubernetes, marketing automation. 5+ years of experience').build(),
    );
    const report = matchReport(requirement, resume);
    expect(report.proven.map((s) => [s.label, s.yourWord])).toEqual([
      ['Docker', undefined],
      ['marketing automation', 'HubSpot'],
    ]);
    expect(report.listedOnly.map((s) => s.label)).toEqual(['Python']);
    expect(report.missing.map((s) => s.label)).toEqual(['Kubernetes']);
    expect(requirement.years).toBe(5);
  });

  it('spells a name properly when the posting does not, and keeps the wording of phrases', () => {
    const { requirement } = tailor(
      'Jo Roe\nQA Engineer',
      aTarget('Role').asking('typescript, ci/cd, marketing automation').build(),
    );
    expect(requirement.skills.map((s) => s.label)).toEqual(
      expect.arrayContaining(['TypeScript', 'CI/CD', 'marketing automation']),
    );
  });

  it('knows skills only the CV names', () => {
    const cv = 'Jo Roe\nBaker\n\nSkills\nSourdough lamination, Cooking';
    const { resume, requirement } = tailor(cv, aTarget('Baker').asking('Sourdough lamination every night').build());
    expect(matchReport(requirement, resume).listedOnly.map((s) => s.name)).toContain('Sourdough lamination');
  });
});

describe('editing as text', () => {
  const before: ResumeLine[] = [
    { kind: 'entry', text: 'Nurse' },
    { kind: 'detail', text: '2019 - 2020' },
    { kind: 'bullet', text: 'Care' },
  ];

  it('text and back is the same', () => expect(textToLines(linesToText(before), before)).toEqual(before));

  it('new bullets, changed titles and removed lines', () => {
    expect(textToLines('Senior Nurse\n2019 - 2020\n- Care\n• Triage\n\n', before)).toEqual([
      { kind: 'entry', text: 'Senior Nurse' },
      before[1],
      before[2],
      { kind: 'bullet', text: 'Triage' },
    ]);
  });
});

describe('files', () => {
  const { resume } = tailor(sampleCv('software-tester'), aTarget('QA').build());

  it('the .docx reads back with the same text, and as the same person', async () => {
    const text = await docxToText(resumeToDocx(resume));
    for (const line of [resume.name, ...resume.contact, ...resume.sections.flatMap((s) => s.lines.map((l) => l.text))])
      expect(text).toContain(line);
    expect(parseProfile(text, TODAY)).toMatchObject({
      name: 'Alex Morgan',
      countryCode: 'IN',
      yearsOfExperience: 10.5,
    });
  });

  it('escapes XML and drops characters XML forbids', () => {
    expect(escapeXml('R&D <b> "x"\u0007')).toBe('R&amp;D &lt;b&gt; &quot;x&quot;');
  });

  it('gives the CRC-32 check value', () => expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926));

  it('an emptied section leaves no heading behind', () => {
    const cut = { ...resume, sections: resume.sections.map((s) => (s.kind === 'education' ? { ...s, lines: [] } : s)) };
    expect(resumeToText(cut)).not.toContain('EDUCATION');
  });

  it('file names are safe in any alphabet', () => {
    expect(resumeFileName(resume, 'QA / Test: Engineer (m/w/d)', 'docx')).toBe(
      'Alex-Morgan-Resume-QA-Test-Engineer-m-w-d.docx',
    );
    expect(resumeFileName({ ...resume, name: 'Søren Łódź' }, '', 'txt')).toBe('Søren-Łódź-Resume.txt');
  });
});

describe('job title of a pasted description', () => {
  it.each([
    ['Acme Ltd\nJob title: Lead Beekeeper\nWe keep bees.', 'Lead Beekeeper'],
    ['## Senior QA Engineer (m/f/d)\nAcme, Berlin', 'Senior QA Engineer (m/f/d)'],
    ['About us\nWe are looking for a QA Engineer who likes bees.', undefined],
    ['', undefined],
  ])('%j -> %j', (text, title) => expect(guessTitle(text)).toBe(title));
});
