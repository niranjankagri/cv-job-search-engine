/** Professions that share words in their titles, told apart by the title and by what the text talks about. */
import { describe, expect, it } from 'vitest';
import { familyLabel, relation, roleFamily } from '../../src/knowledge/role-families';
import { DEFAULT_LIMITS } from '../../src/match/limits';
import { Scorer } from '../../src/match/scorer';
import type { Profile } from '../../src/model/types';
import { aJob, TODAY } from '../builders/job-builder';
import { seniorTester } from '../builders/personas';
import { aProfile } from '../builders/profile-builder';

const score = (title: string, text: string, profile: Profile) =>
  new Scorer(undefined, () => TODAY).scoreAll([aJob().titled(title).describedAs(text).build()], profile)[0]!;

const SOFTWARE = 'Write test cases in Selenium and Playwright, run regression tests in CI/CD.';
const NDT = 'Inspect spacecraft parts with ultrasonic, radiographic and penetrant methods. ASNT Level II.';
const FACTORY = 'Measure machined parts with calipers and a CMM, read blueprints, work with SPC and ISO 9001.';
const ELECTRONICS = 'Test PCBs with an oscilloscope and a multimeter, read schematics, solder circuits.';
const LAB = 'Prepare specimens and reagents, run HPLC and assays under GLP.';
const WARD = 'Care for patients on the ward, vital signs, care plans, medication administration.';
const PLC = 'Program Siemens PLC and SCADA systems, commissioning of control panels.';
const AI = 'Build AI agents and workflows with n8n, Zapier and OpenAI prompts.';
const RPA = 'Build software robots in UiPath and Blue Prism, process mining.';

describe('profession of a posting', () => {
  it.each([
    ['Non-Destructive Testing Technician', '', 'material-testing'],
    ['NDT Inspector', '', 'material-testing'],
    ['Weld Inspector', '', 'material-testing'],
    ['Test Technician', NDT, 'material-testing'],
    ['Tester', SOFTWARE, 'software-testing'],
    ['Tester', '', 'software-testing'],
    ['Test Engineer', ELECTRONICS, 'electrical'],
    ['Test Engineer', SOFTWARE, 'software-testing'],
    ['Hardware Test Engineer', '', 'electrical'],
    ['Vehicle Test Engineer', '', 'mechanical'],
    ['Quality Engineer', FACTORY, 'product-quality'],
    ['Quality Engineer', SOFTWARE, 'software-testing'],
    ['QA Engineer', FACTORY, 'product-quality'],
    ['QA Manager', '', 'software-testing'],
    ['QA Technician', '', 'product-quality'],
    ['Manufacturing Quality Engineer', '', 'product-quality'],
    ['Laboratory Technician', '', 'laboratory'],
    ['Quality Analyst', LAB, 'laboratory'],
    ['Mechanical Engineer', '', 'mechanical'],
    ['Electrician', '', 'electrical'],
    ['Automation Engineer', SOFTWARE, 'software-testing'],
    ['Automation Engineer', PLC, 'industrial-automation'],
    ['Automation Engineer', AI, 'ai-automation'],
    ['Automation Engineer', RPA, 'process-automation'],
    ['Automation Engineer', '', undefined],
    ['Specialist II', WARD, 'nursing'],
    ['Specialist II', 'You are flexible and enjoy patients.', undefined],
  ])('%s, "%s" -> %s', (title, text, family) => expect(roleFamily(title, text)).toBe(family));

  it('relations and names', () => {
    expect(relation('software-testing', 'material-testing')).toBe('unrelated');
    expect(relation('product-quality', 'material-testing')).toBe('related');
    expect(relation('laboratory', 'software-testing')).toBe('unrelated');
    expect(familyLabel('material-testing')).toBe('non-destructive and material testing');
    expect(familyLabel('product-quality')).toBe('manufacturing quality');
  });
});

describe('unrelated professions in the score', () => {
  const GENERIC = 'Agile, Scrum, Jira, communication, teamwork, SQL and test plans. Quality assurance.';

  it.each([
    ['Non-Destructive Testing Technician', NDT],
    ['Test Technician', NDT],
    ['Quality Engineer', FACTORY],
    ['Test Engineer', ELECTRONICS],
    ['Laboratory Technician', LAB],
    ['Automation Engineer', PLC],
  ])('%s is not a match for a software tester, whatever they share', (title, text) => {
    const result = score(title, `${text} ${GENERIC}`, seniorTester().build());
    expect(result.score).toBeLessThanOrEqual(DEFAULT_LIMITS.unrelated);
    expect(result.reasons.map((r) => r.text).join()).toContain('A different profession');
  });

  it('works the other way round: a material tester gets the ndt job, not the software one', () => {
    const profile = aProfile()
      .withTitles('NDT Technician')
      .withCustomSkills('Ultrasonic testing', 'Radiography')
      .withSkills('Welding')
      .withExperience(6, 'mid')
      .build();
    const own = score(
      'Non-Destructive Testing Technician',
      `Ultrasonic testing, radiography, welding. ${NDT}`,
      profile,
    );
    expect(own.verdict).toBe('strong');
    expect(score('QA Engineer', SOFTWARE, profile).score).toBeLessThanOrEqual(DEFAULT_LIMITS.unrelated);
  });

  it('general skills alone never make a good match for a role that is not known', () => {
    const result = score(
      'Coordinator',
      'Agile, Scrum, Jira and Confluence. Great communication.',
      seniorTester().build(),
    );
    expect(result.score).toBeLessThanOrEqual(DEFAULT_LIMITS.genericSkills);
    expect(result.verdict).toBe('partial');
  });

  it('they count in full for people whose profession they are', () => {
    const master = aProfile().withTitles('Scrum Master').withSkills('Agile', 'Scrum', 'Jira', 'Kanban').build();
    expect(score('Scrum Master', 'Agile, Scrum, Jira and Kanban.', master).verdict).toBe('strong');
  });

  it('a title without a clear profession does not keep unrelated jobs in the list', () => {
    const profile = seniorTester().withTitles('QA Automation Engineer', 'Consultant').build();
    expect(score('Non-Destructive Testing Technician', NDT, profile).score).toBeLessThanOrEqual(
      DEFAULT_LIMITS.unrelated,
    );
  });
});
