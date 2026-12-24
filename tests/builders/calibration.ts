/**
 * Postings as the boards write them, sorted by hand into four groups for the senior test engineer of personas.ts
 * (India, 10.5 years, needs a visa, would move to Germany, the Netherlands, Denmark or Sweden). The scoring is checked
 * against the groups as a whole, so that no weight is tuned for one posting.
 */
import type { Job } from '../../src/model/types';
import { aJob, type JobBuilder } from './job-builder';

export type Group = 'apply' | 'worth a look' | 'poor' | 'wrong';

interface Case {
  readonly group: Group;
  readonly job: Job;
}

const posting = (title: string, about: string, duties: string[], needs: string[], rest = ''): JobBuilder =>
  aJob()
    .titled(title)
    .describedAs(
      [
        about,
        'Responsibilities:',
        ...duties.map((line) => `- ${line}`),
        'Requirements:',
        ...needs.map((line) => `- ${line}`),
        'What we offer:',
        '- A friendly team, time to learn and modern hardware.',
        rest,
      ].join('\n'),
    );

const UI_TESTS = [
  'Build and maintain automated UI tests with Selenium and Playwright.',
  'Test REST services with REST Assured.',
  'Run the suites in Jenkins and report the results.',
];

const CASES: ReadonlyArray<readonly [Group, JobBuilder]> = [
  // Work, level and place all fit.
  [
    'apply',
    posting('Senior QA Automation Engineer', 'We build payment software.', UI_TESTS, [
      '8+ years of experience in test automation.',
      'Java, Selenium and TestNG are required.',
      'Jenkins or GitHub Actions.',
      'Kubernetes is a plus.',
    ]).remoteFor('Worldwide'),
  ],
  [
    'apply',
    posting('SDET', 'A travel platform with 200 people.', UI_TESTS, [
      '5+ years of experience.',
      'Strong Java or Kotlin.',
      'Playwright, Cypress or Selenium is a must.',
      'SQL.',
    ]).remoteFor('India'),
  ],
  [
    'apply',
    posting('Senior Test Automation Engineer', 'Health records for clinics.', UI_TESTS, [
      '7+ years of experience in software testing.',
      'Java, REST Assured and Cucumber are required.',
      'Experience with Docker is nice to have.',
    ]).remoteFor('APAC'),
  ],
  [
    'apply',
    posting(
      'Lead QA Engineer',
      'Online shop software.',
      [...UI_TESTS, 'Guide two testers.'],
      ['10+ years of experience.', 'Selenium, Java and Jenkins are required.'],
    ).remoteFor('Anywhere'),
  ],
  // Good work, but something has to be cleared first.
  [
    'worth a look',
    posting('Senior QA Engineer', 'Software for energy grids.', UI_TESTS, [
      '6+ years of experience.',
      'Java and Selenium are required.',
      'Golang is used by the developers.',
    ]).onSiteIn('Berlin, Germany'),
  ],
  [
    'worth a look',
    posting(
      'QA Automation Engineer',
      'A bank for small companies.',
      UI_TESTS,
      ['4+ years of experience.', 'Java, Selenium and SQL are required.'],
      'We offer visa sponsorship.',
    ).onSiteIn('Amsterdam, Netherlands'),
  ],
  [
    'worth a look',
    posting('QA Engineer', 'Games for phones.', UI_TESTS, [
      '3-5 years of experience.',
      'Java and Playwright.',
      'Python is a plus.',
    ]).remoteFor('India'),
  ],
  // The field is right, the job is not.
  [
    'poor',
    posting('QA Automation Engineer', 'For recent graduates and junior engineers.', UI_TESTS, [
      '0-1 year of experience.',
      'Java, Selenium and Playwright.',
    ]).remoteFor('Worldwide'),
  ],
  [
    'poor',
    posting(
      'QA Engineer',
      'Mobile banking.',
      ['Test our apps with Appium.', 'Write tests in Swift and Kotlin.'],
      ['5+ years of experience.', 'Appium, Swift, Kotlin, Python and AWS are required.', 'Jira.'],
    ).remoteFor('Worldwide'),
  ],
  [
    'poor',
    posting(
      'Senior Java Developer',
      'Insurance software.',
      ['Build services in Spring Boot.', 'Design with Kafka.'],
      ['8+ years of experience.', 'Java, Spring Boot, Kafka, Kubernetes and AWS are required.'],
    ).remoteFor('Worldwide'),
  ],
  // Another profession, whatever words it shares.
  [
    'wrong',
    posting(
      'Non-Destructive Testing Technician',
      'We build spacecraft. Quality assurance matters here. Agile teams.',
      ['Inspect welds with ultrasonic and radiographic methods.', 'Write test plans and reports in Jira.'],
      ['ASNT Level II.', 'Communication, teamwork and Agile are required.'],
    ).remoteFor('Worldwide'),
  ],
  [
    'wrong',
    posting(
      'Automation Engineer',
      'A plant for car parts.',
      ['Program PLC and SCADA systems.', 'Commissioning of control panels.'],
      ['5+ years of experience.', 'Siemens PLC, Python and SQL are required.'],
    ).remoteFor('Worldwide'),
  ],
  [
    'wrong',
    posting(
      'Quality Engineer',
      'Parts for aircraft.',
      ['Run first article inspections with a CMM.', 'Work with suppliers on CAPA.'],
      ['Six Sigma, SPC and AS9100.', 'Agile and Jira.'],
    ).remoteFor('Worldwide'),
  ],
  [
    'wrong',
    posting(
      'Marketing Automation Manager',
      'Shoes.',
      ['Run HubSpot campaigns.', 'Report in SQL.'],
      ['5+ years of experience.', 'HubSpot, SEO and SQL are required.'],
    ).remoteFor('Worldwide'),
  ],
];

export const calibrationJobs = (): Case[] => CASES.map(([group, builder]) => ({ group, job: builder.build() }));
