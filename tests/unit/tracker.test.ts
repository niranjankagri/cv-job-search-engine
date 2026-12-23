import { describe, expect, it } from 'vitest';
import {
  changeStatus,
  earlierApplications,
  editApplication,
  manualJob,
  reminders,
  startApplication,
  wasSent,
} from '../../src/tracker/application';
import { applicationsToCsv, applicationsToXlsx, neutralised } from '../../src/tracker/export';
import { anApplication, applicationsOf } from '../builders/application-builder';
import { aJob, TODAY } from '../builders/job-builder';

describe('an application', () => {
  it('keeps every status with its time; the first "applied" sets the date', () => {
    const application = anApplication().movedTo('applied', '2026-12-01').movedTo('rejected', '2026-12-10').build();
    expect(application.history.map((c) => [c.status, c.at.slice(0, 10)])).toEqual([
      ['saved', '2026-11-01'],
      ['applied', '2026-12-01'],
      ['rejected', '2026-12-10'],
    ]);
    expect(application.appliedOn).toBe('2026-12-01');
  });

  it('the same status twice is one entry; a date the user set is kept', () => {
    const saved = startApplication(aJob().build(), 'saved', TODAY);
    expect(changeStatus(saved, 'saved', TODAY)).toBe(saved);
    const dated = editApplication(saved, { appliedOn: '2026-10-05' });
    expect(changeStatus(dated, 'applied', TODAY).appliedOn).toBe('2026-10-05');
  });

  it('emptied fields are removed, the history is not', () => {
    const application = editApplication(
      anApplication()
        .with({ notes: 'x', interviews: ['2026-12-30T10:00'] })
        .build(),
      {
        notes: '',
        interviews: [],
      },
    );
    expect(application).not.toHaveProperty('notes');
    expect(application).not.toHaveProperty('interviews');
    expect(application.history).toHaveLength(1);
  });

  it('withdrawn after applying still counts as sent; only saved does not', () => {
    expect(wasSent(anApplication().movedTo('applied', '2026-12-01').movedTo('withdrawn', '2026-12-02').build())).toBe(
      true,
    );
    expect(wasSent(anApplication().movedTo('withdrawn', '2026-12-02').build())).toBe(false);
  });
});

describe('warning before applying twice', () => {
  it('names applications to the same company, the same title first', () => {
    const sent = (title: string, company: string) =>
      anApplication(aJob().titled(title).from('remotive', company).build()).movedTo('applied', '2026-12-01').build();
    const all = applicationsOf(
      sent('Baker', 'Bright & Co.'),
      sent('QA Engineer', 'Bright & Co'),
      sent('QA Engineer', 'Other'),
      anApplication(aJob().titled('QA Engineer').from('remotive', 'Bright Co').build()).build(),
    );
    const job = aJob().titled('QA engineer').from('jobicy', 'bright & co').build();
    expect(earlierApplications(all, job).map((a) => a.job.title)).toEqual(['QA Engineer', 'Baker']);
    expect(earlierApplications(all, aJob().from('jobicy', '').build())).toEqual([]);
  });
});

describe('reminders', () => {
  it('upcoming interviews and due follow-ups in order; past interviews and closed applications are left out', () => {
    const all = applicationsOf(
      anApplication()
        .with({ interviews: ['2026-12-10T10:00', '2026-12-28T09:30', '2027-03-01T09:00'] })
        .build(),
      anApplication().with({ followUpOn: '2026-12-20' }).build(),
      anApplication().with({ followUpOn: '2026-12-23' }).movedTo('rejected', '2026-12-21').build(),
    );
    expect(reminders(all, TODAY).map((r) => [r.kind, r.at, r.overdue])).toEqual([
      ['follow-up', '2026-12-20', true],
      ['interview', '2026-12-28T09:30', false],
    ]);
  });
});

describe('a job entered by hand', () => {
  it('has its own source and trimmed fields', () => {
    expect(manualJob({ title: ' Chef ', company: 'Casa', location: 'Remote, Spain' }, TODAY)).toMatchObject({
      source: 'manual',
      title: 'Chef',
      remote: true,
      url: '',
    });
  });
});

describe('export', () => {
  const risky = anApplication(aJob().titled('=HYPERLINK("https://evil.test")').from('jobicy', 'A "B" <C>').build())
    .with({ notes: '  +1 call, then\nwrite' })
    .build();

  it('no cell can run as a formula', () => {
    for (const cell of ['=1', '+1', '-1', '@x', ' =1', '\t=1', '\r=1']) expect(neutralised(cell)).toBe(`'${cell}`);
    expect(neutralised('QA = quality')).toBe('QA = quality');
    const csv = applicationsToCsv(applicationsOf(risky));
    expect(csv).toContain(`"'=HYPERLINK(""https://evil.test"")","A ""B"" <C>","Saved"`);
    expect(csv).toContain(`"'  +1 call, then\nwrite"`);
  });

  it('the Excel file holds text cells only, escaped', () => {
    // The parts are stored uncompressed, so the file can be read as it is.
    const sheet = new TextDecoder().decode(applicationsToXlsx(applicationsOf(risky)));
    expect(sheet).toContain('A "B" &lt;C&gt;');
    expect(sheet).toContain('=HYPERLINK');
    expect(sheet).not.toMatch(/<f>|t="str"/);
    expect(sheet).toContain('autoFilter ref="A1:Q2"');
  });

  it('leaves out a link that is not a web address', () => {
    const job = { ...aJob().build(), url: 'javascript:alert(1)' };
    expect(applicationsToCsv(applicationsOf(anApplication(job).build()))).not.toContain('javascript');
  });
});
