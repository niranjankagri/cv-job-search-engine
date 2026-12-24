/** Reports: counted from real data, honest when there is little, safe to open in a spreadsheet. */
import { describe, expect, it } from 'vitest';
import { buildReport, reportToBlocks, reportToCsv, type Report } from '../../src/insights/report';
import { Scorer } from '../../src/match/scorer';
import type { Job } from '../../src/model/types';
import { blocksToPdf } from '../../src/resume/pdf-writer';
import { TEMPLATES } from '../../src/resume/templates';
import { anApplication, applicationsOf } from '../builders/application-builder';
import { aJob, TODAY } from '../builders/job-builder';
import { seniorTester } from '../builders/personas';

const qa = (company: string, text = 'Java and Selenium are required. Kubernetes is required.') =>
  aJob().titled('Senior QA Automation Engineer').from('jobicy', company).describedAs(text);
const daysAgo = (days: number) => new Date(TODAY.getTime() - days * 86_400_000).toISOString();
const report = (jobs: [Job, number][], period: 'week' | 'month' = 'week', applications = {}) =>
  buildReport(period, {
    results: new Scorer(undefined, () => TODAY).scoreAll(
      jobs.map(([job]) => job),
      seniorTester().build(),
    ),
    seen: Object.fromEntries(jobs.map(([job, days]) => [job.id, daysAgo(days)])),
    applications,
    now: TODAY,
  });
const rows = (r: Report, id: string) => r.sections.find((s) => s.id === id)!.rows;
const items = (r: Report, id: string) => rows(r, id).map((row) => row.item);

describe('report', () => {
  it('holds only what was found in its period', () => {
    const jobs: [Job, number][] = [
      [qa('New Ltd').build(), 2],
      [qa('Old Ltd').build(), 20],
      [qa('Old Ltd').build(), 3],
    ];
    expect(items(report(jobs), 'companies')).toEqual(['New Ltd']);
    expect(rows(report(jobs), 'summary')[0]!.value).toBe(2);
    expect(rows(report(jobs, 'month'), 'summary')[0]!.value).toBe(3);
    expect(items(report(jobs, 'month'), 'companies').sort()).toEqual(['New Ltd', 'Old Ltd']);
  });

  it('skills: requested, missing and to learn', () => {
    const r = report([
      [qa('A').build(), 1],
      [qa('B').build(), 1],
    ]);
    expect(items(r, 'skills')).toEqual(expect.arrayContaining(['Java', 'Selenium', 'Kubernetes']));
    expect(items(r, 'missing')).toEqual(['Kubernetes']);
    expect(items(r, 'learning')).toEqual(['Kubernetes']);
  });

  it('remote and sponsored jobs; one that is ruled out is no opportunity', () => {
    const visa = qa('Visa GmbH', 'Java and Selenium are required. We offer visa sponsorship and relocation.')
      .onSiteIn('Berlin, Germany')
      .build();
    const r = report([
      [visa, 1],
      [qa('Anywhere').build(), 1],
      [qa('US').remoteFor('USA only').build(), 1],
    ]);
    expect(rows(r, 'visa').map((x) => x.detail)).toEqual([expect.stringContaining('Visa GmbH')]);
    expect(rows(r, 'remote').map((x) => x.detail)).toEqual([expect.stringContaining('Anywhere')]);
    expect(rows(r, 'best').some((x) => x.detail.includes('US,'))).toBe(false);
  });

  it('applications and interview conversion', () => {
    const applications = applicationsOf(
      anApplication(qa('A').build())
        .movedTo('applied', '2026-12-18')
        .movedTo('interview-scheduled', '2026-12-20')
        .build(),
      anApplication(qa('B').build()).movedTo('applied', '2026-11-20').build(),
      anApplication(qa('C').build()).build(),
    );
    const r = report([], 'week', applications);
    expect(rows(r, 'applications').map((x) => [x.detail, x.value])).toEqual([['A', '2026-12-18']]);
    expect(rows(r, 'summary').at(-1)).toMatchObject({
      value: '50%',
      detail: '1 of all 2 applications led to an interview',
    });
  });

  it('a trend needs enough jobs on both sides', () => {
    const many = (days: number, text: string) =>
      Array.from({ length: 12 }, (_, i): [Job, number] => [qa(`C${days}-${i}`, text).build(), days]);
    const plain = 'Java and Selenium are required.';
    expect(items(report([...many(1, `${plain} Playwright is required.`), ...many(20, plain)]), 'emerging')).toEqual([
      'Playwright',
    ]);
    const few = report([[qa('A').build(), 1]]);
    expect(rows(few, 'emerging')).toEqual([]);
    expect(few.sections.find((s) => s.id === 'emerging')!.empty).toContain('at least 10');
  });

  it('an empty report has no invented numbers', () => {
    const r = report([]);
    for (const section of r.sections.slice(1)) {
      expect(section.rows).toEqual([]);
      expect(section.empty).not.toBe('');
    }
    expect(rows(r, 'summary').map((x) => x.value)).toEqual([0, 0, 0, 'none yet']);
  });
});

describe('export', () => {
  it('csv: quotes, and no text that a spreadsheet would run', () => {
    const csv = reportToCsv(report([[qa('Smith, "Co"').titled('=HYPERLINK("x")').build(), 1]]));
    expect(csv).toContain('"Smith, ""Co"""');
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    expect(csv).not.toMatch(/(?:^|,)"?=/m);
  });

  it('pdf holds every section', async () => {
    const r = report([[qa('A').build(), 1]]);
    const blocks = reportToBlocks(r);
    for (const { title } of r.sections) expect(blocks).toContainEqual({ kind: 'heading', text: title });
    const bytes = await blocksToPdf(blocks, TEMPLATES.modern, r.title);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
  });
});
