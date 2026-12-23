/**
 * One group per defect that users ran into, on the business logic that caused it. A failure here means that an old
 * defect is back.
 */
import { describe, expect, it } from 'vitest';
import { Controller } from '../../src/app/controller';
import { AppStorage } from '../../src/app/storage';
import { countResults, DEFAULT_FILTERS, visibleResults } from '../../src/app/store';
import { MemoryStore } from '../../src/jobs/cache';
import { canonicalUrl, dedupe } from '../../src/jobs/dedupe';
import type { HttpClient } from '../../src/jobs/http';
import { searchPlaces, webSearches } from '../../src/jobs/web-search';
import { arrangementOf } from '../../src/match/arrangement';
import { UNRELATED_CAP } from '../../src/match/rules/title-rule';
import { Scorer } from '../../src/match/scorer';
import type { Job, Profile } from '../../src/model/types';
import { fixtureForUrl, sampleCv } from '../builders/fixtures';
import { aJob, TODAY } from '../builders/job-builder';
import { aProfile } from '../builders/profile-builder';

const scorer = new Scorer(undefined, () => TODAY);
const score = (job: Job, profile: Profile) => scorer.scoreAll([job], profile)[0]!;
const tester = () =>
  aProfile()
    .withTitles('QA Automation Engineer', 'Automation Engineer')
    .withSkills('Java', 'Selenium', 'Playwright', 'REST Assured', 'Python', 'CI/CD')
    .withExperience(8, 'senior')
    .livingIn('IN', 'Pune');

const fixtureHttp: HttpClient = async (url) => fixtureForUrl(url);
const controllerWith = (store = new MemoryStore(), http = fixtureHttp) =>
  new Controller({
    storage: new AppStorage(store),
    http,
    now: () => TODAY,
    loadSample: async (n) => sampleCv(n as 'nurse'),
  });

describe('hybrid jobs are not remote', () => {
  it.each([
    ['the title', aJob().titled('QA Engineer (Hybrid)').remoteFor('Germany')],
    ['the location', aJob().titled('QA Engineer').remoteFor('Hybrid - Berlin')],
    [
      'the description',
      aJob()
        .titled('QA Engineer')
        .describedAs('Nice team. This is a hybrid role with an office in Berlin.')
        .remoteFor('Berlin'),
    ],
    [
      'the office days',
      aJob().titled('QA Engineer').describedAs('You work 3 days a week in the office.').remoteFor('Berlin'),
    ],
  ])('found in %s, whatever the board says', (_where, builder) => {
    const job = builder.build();
    expect(arrangementOf(job)).toMatchObject({
      kind: 'hybrid',
      conflict: expect.stringContaining('The board says remote'),
    });
  });

  it('technology words and "remote or hybrid" do not make a job hybrid', () => {
    const kind = (text: string) => arrangementOf(aJob().titled('QA Engineer').describedAs(text).build()).kind;
    expect(kind('You test our hybrid cloud and hybrid mobile apps.')).toBe('remote');
    expect(kind('Work remote or hybrid, as you like.')).toBe('remote');
  });

  it('the filter "Remote only" leaves hybrid jobs out', async () => {
    const controller = controllerWith(new MemoryStore(), async () => ({
      jobs: ['Tester (Hybrid)', 'Tester'].map((title, id) => ({
        id: id + 1,
        title,
        url: `https://remotive.com/${id}`,
        company_name: 'Acme',
        candidate_required_location: 'Worldwide',
      })),
    }));
    await controller.readSample('software-tester');
    controller.setSources(['remotive']);
    await controller.findJobs();
    controller.setFilters({ ...DEFAULT_FILTERS, minScore: 0, showBlocked: true, remoteOnly: true });
    expect(visibleResults(controller.store.get()).map((r) => r.job.title)).toEqual(['Tester']);
  });
});

describe('unrelated automation roles are not strong matches for a QA automation profile', () => {
  const shared = 'Python, Java, CI/CD, REST Assured and Selenium. Docker is used too.';

  it.each([
    ['AI Automation Engineer', `Build AI agents with n8n, Zapier and LLMs. ${shared}`],
    ['AI Workflow Automation Engineer', `Automate business processes. ${shared}`],
    ['Industrial Automation Engineer', `PLC and SCADA programming. ${shared}`],
    ['RPA Engineer', `Software robots in UiPath. ${shared}`],
    // The title alone is ambiguous: the description decides.
    ['Automation Engineer', `Program PLC and HMI for our production line, commissioning at the customer. ${shared}`],
  ])('limits the score of: %s', (title, description) => {
    const result = score(aJob().titled(title).describedAs(description).build(), tester().build());
    expect(result.score).toBeLessThanOrEqual(UNRELATED_CAP);
    expect(result.reasons.map((r) => r.text).join()).toContain('A different profession');
  });

  it.each(['QA Automation Engineer', 'SDET', 'Test Automation Architect', 'AI Test Automation Engineer'])(
    '%s stays relevant',
    (title) => {
      const result = score(aJob().titled(title).describedAs(shared).build(), tester().build());
      expect(result.score).toBeGreaterThanOrEqual(70);
    },
  );

  it('a bare "Automation Engineer" who tests is a QA role', () => {
    const job = aJob().titled('Automation Engineer').describedAs(`Automated tests and regression. ${shared}`).build();
    expect(score(job, tester().build()).score).toBeGreaterThanOrEqual(70);
  });
});

describe('mandatory, optional and unnecessary skills', () => {
  const job = () =>
    aJob()
      .titled('Senior QA Automation Engineer')
      .describedAs(
        'Required skills include Java, Selenium, Playwright and REST Assured.\nKubernetes is a nice-to-have.\nNo experience with Ruby is required.',
      )
      .build();

  it('the mandatory scenario: four required, Kubernetes optional, Ruby not asked for', () => {
    const result = score(
      job(),
      aProfile()
        .withTitles('QA Automation Engineer')
        .withSkills('Java', 'Selenium', 'Playwright', 'REST Assured')
        .build(),
    );
    const of = (necessity: string) =>
      result.features.requirements.filter((r) => r.necessity === necessity).map((r) => r.name);
    expect(of('mandatory')).toEqual(['Java', 'Selenium', 'Playwright', 'REST Assured']);
    expect(of('preferred')).toEqual(['Kubernetes']);
    expect(of('unnecessary')).toEqual(['Ruby']);
    expect(result.mandatory).toEqual({ have: 4, total: 4 });
    expect(result.missingMandatory).toEqual([]);
    expect(result.missingPreferred).toEqual(['Kubernetes']);
    expect(result.missingSkills).toEqual(['Kubernetes']);
  });

  it('an unnecessary skill changes nothing in the score', () => {
    const with_ = aJob().titled('QA Engineer').describedAs('Java is required. Ruby is not required.').build();
    const without = aJob().titled('QA Engineer').describedAs('Java is required.').build();
    expect(score(with_, tester().build()).score).toBe(score(without, tester().build()).score);
  });

  it('a missing optional skill costs much less than a missing mandatory one', () => {
    const points = (text: string) =>
      score(aJob().titled('QA Engineer').describedAs(text).build(), tester().build()).score;
    const optional = points('Java is required. Kubernetes is a plus.');
    const mandatory = points('Java and Kubernetes are required.');
    const complete = points('Java is required.');
    expect(complete - optional).toBeLessThan((complete - mandatory) / 2);
  });
});

describe('saved jobs after a refresh', () => {
  it('are scored and listed at once, without a search', async () => {
    const store = new MemoryStore();
    const first = controllerWith(store);
    await first.readSample('software-tester');
    await first.findJobs();
    const job = first.store.get().results[0]!.job;
    first.toggleSaved(job);

    const reloaded = controllerWith(store, async () => {
      throw new Error('no request expected');
    });
    reloaded.setFilters({ savedOnly: true });
    expect(visibleResults(reloaded.store.get()).map((r) => r.job.id)).toEqual([job.id]);
  });
});

describe('external searches follow the wish to relocate', () => {
  const mover = () =>
    aProfile()
      .livingIn('IN', 'Pune')
      .preferring({ relocate: true, targetCountries: ['DE', 'NL'], targetCities: ['Berlin'] });

  it('search the target places, not the current city', () => {
    const profile = mover().build();
    expect(searchPlaces(profile).map((p) => p.label)).toEqual([
      'Berlin, Germany',
      'Germany',
      'Netherlands',
      'Pune, India',
      'Remote, India',
    ]);
    const urls = webSearches(profile).map((s) => s.url);
    expect(urls[0]).toContain('location=Berlin%2C+Germany');
    expect(urls[1]).toContain('https://de.indeed.com/');
    expect(urls.join()).not.toMatch(/Pune|India|naukri/i);
  });

  it('targets are ignored until relocating is chosen', () => {
    const profile = mover().preferring({ relocate: false }).build();
    expect(webSearches(profile)[0]?.url).toContain('location=Pune%2C+India');
  });

  it('relocating does not depend on wanting an office job at home', () => {
    const profile = mover().preferring({ onsite: false }).build();
    expect(score(aJob().onSiteIn('Berlin').build(), profile).blocked).toBe(false);
    expect(score(aJob().onSiteIn('Pune').build(), profile).blocked).toBe(true);
    expect(score(aJob().onSiteIn('Paris').build(), profile)).toMatchObject({ blocked: true });
  });
});

describe('different vacancies of one company are all kept', () => {
  const at = (location: string, description = 'Java') =>
    aJob().titled('QA Engineer').describedAs(description).onSiteIn(location).from('arbeitnow', 'Acme GmbH').build();

  it('an ad put up again with a detail changed is one vacancy, however often', () => {
    const text = Array.from({ length: 150 }, (_, i) => `word${i}`).join(' ');
    const ad = (id: string, day: number, description: string, city = 'Berlin') => ({
      ...aJob().build(),
      id,
      url: `https://remotejobs.org/${id}`,
      source: 'remotejobs' as const,
      title: 'QA Engineer',
      company: 'Isar',
      location: city,
      description,
      postedAt: `2026-12-${day}T00:00:00Z`,
    });
    const kept = dedupe([ad('a', 10, text), ad('b', 20, `${text} now 40 USD`), ad('c', 15, `${text} soon`)]);
    expect(kept.map((job) => job.id)).toEqual(['b']);
    expect(kept[0]?.alternates).toBeUndefined();
    // Another place, or another team with a quarter of its own words.
    const team = text.replace(/word1\d/g, (word) => `${word}x`);
    expect(dedupe([ad('a', 10, text), ad('d', 10, text, 'Munich'), ad('e', 10, team)])).toHaveLength(3);
  });

  it('same title in two cities, or for two teams', () => {
    expect(dedupe([at('Berlin'), at('Munich'), at('Berlin', 'Python')])).toHaveLength(3);
  });

  it('on two boards: only when the places agree', () => {
    const other = (location: string) =>
      aJob().titled('QA Engineer (m/w/d)').onSiteIn(location).from('jobicy', 'Acme').build();
    expect(dedupe([at('Berlin'), other('Munich')])).toHaveLength(2);
    const merged = dedupe([at('Berlin'), at('Munich'), other('Berlin')]);
    expect(merged).toHaveLength(2);
    expect(merged[0]?.alternates).toHaveLength(1);
  });

  it('the same address is the same job, whatever tracking it carries', () => {
    expect(canonicalUrl('https://www.a.test/j/1/?utm_source=x&id=2')).toBe(canonicalUrl('http://a.test/j/1?id=2'));
    expect(canonicalUrl('not a url')).toBe('not a url');
  });
});

describe('old vacancies do not lead the list', () => {
  const posted = (iso: string) =>
    aJob().titled('QA Automation Engineer').describedAs('Java, Selenium, Playwright, Python').postedOn(iso).build();

  it('the same job ranks by age, and one over a month old is never a strong match', () => {
    const [fresh, month, old] = [posted('2026-12-20'), posted('2026-11-15'), posted('2026-09-01')];
    const ranked = scorer.scoreAll([old, month, fresh], tester().build());
    expect(ranked.map((r) => r.job)).toEqual([fresh, month, old]);
    expect(ranked.map((r) => r.verdict)).toEqual(['strong', 'good', 'partial']);
    expect(ranked[2]?.reasons.map((r) => r.text)).toContain('Older than 60 days: score limited to 49');
  });
});

describe('result statistics', () => {
  it('count every hidden job once: the parts add up to the total', async () => {
    const controller = controllerWith();
    await controller.readSample('marketing-manager');
    controller.updateProfile({ ...controller.store.get().profile!, excludeWords: ['HubSpot'] });
    await controller.findJobs();
    for (const filters of [
      {},
      { minScore: 60 },
      { remoteOnly: true, text: 'manager' },
      { showBlocked: true, minScore: 0 },
    ]) {
      controller.setFilters({ ...DEFAULT_FILTERS, ...filters });
      const { total, shown, hidden } = countResults(controller.store.get());
      expect(shown + Object.values(hidden).reduce((a, b) => a + b, 0)).toBe(total);
      expect(shown).toBe(visibleResults(controller.store.get()).length);
    }
  });
});

describe('"is a must" means required', () => {
  it('in a sentence of its own', () => {
    const result = score(
      aJob().titled('QA Engineer').describedAs('Java is used here. Docker is a must.').build(),
      tester().build(),
    );
    expect(result.missingMandatory).toEqual(['Docker']);
  });
});
