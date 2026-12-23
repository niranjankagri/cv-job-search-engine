import { describe, expect, it } from 'vitest';
import { countryCodeOf, skillMatcher, titleMatcher } from '../../src/knowledge';
import { levelIn } from '../../src/knowledge/languages';
import { SKILLS } from '../../src/knowledge/skills';
import { isCaseSensitive, normalizeText, TermMatcher } from '../../src/knowledge/term-matcher';
import { levelOfTitle, roleWords } from '../../src/knowledge/titles';

const names = (text: string) =>
  skillMatcher()
    .find(text)
    .map((hit) => hit.name);

describe('TermMatcher word boundaries', () => {
  it('does not find Java inside JavaScript', () => {
    expect(names('JavaScript developer')).toEqual(['JavaScript']);
  });

  it('finds terms with symbols: C++, C#, .NET, Node.js, CI/CD', () => {
    expect(names('C++ and C# on .NET, Node.js, CI/CD.')).toEqual(['C++', 'C#', '.NET', 'Node.js', 'CI/CD']);
  });

  it('maps aliases to one name and counts every mention', () => {
    const hits = skillMatcher().find('K8s clusters. We run Kubernetes. OpenShift too.');
    expect(hits).toEqual([{ name: 'Kubernetes', count: 3 }]);
  });

  it('matches ordinary-word aliases only as written: Spring the framework, not spring the season', () => {
    expect(names('Spring Boot services')).toEqual(['Spring Boot']);
    expect(names('we start in spring 2027 with a lean team')).toEqual([]);
    expect(names('Rest assured, we pay well')).toEqual([]);
  });

  it('matches short acronyms case-sensitively', () => {
    expect(names('QA team')).toContain('Quality assurance');
    expect(names('a qa team')).not.toContain('Quality assurance');
    expect(isCaseSensitive('QA')).toBe(true);
    expect(isCaseSensitive('Python')).toBe(false);
  });

  it('normalises typographic characters before matching', () => {
    expect(normalizeText('Test\u2013automation\u00A0\u201Cquoted\u201D')).toBe('Test-automation "quoted"');
  });

  it('gives the canonical name of a typed alias', () => {
    expect(skillMatcher().canonicalName('  k8s ')).toBe('Kubernetes');
    expect(skillMatcher().canonicalName('Not a skill')).toBeUndefined();
  });

  it('works with an empty dictionary', () => {
    expect(new TermMatcher([]).find('anything')).toEqual([]);
  });

  it('has no alias listed under two different skills', () => {
    const seen = new Map<string, string>();
    for (const skill of SKILLS) {
      for (const alias of [skill.name, ...(skill.aliases ?? [])]) {
        const key = isCaseSensitive(alias) ? alias : alias.toLowerCase();
        expect(seen.get(key) ?? skill.name, `"${alias}"`).toBe(skill.name);
        seen.set(key, skill.name);
      }
    }
  });
});

describe('titles', () => {
  it('reads the level a title states', () => {
    expect(levelOfTitle('Senior Software Engineer')).toBe('senior');
    expect(levelOfTitle('Junior Accountant')).toBe('junior');
    expect(levelOfTitle('Head of Engineering')).toBe('executive');
    expect(levelOfTitle('QA Lead')).toBe('lead');
    expect(levelOfTitle('Werkstudent Marketing')).toBe('intern');
    expect(levelOfTitle('Account Manager')).toBeUndefined();
  });

  it('folds synonyms and drops level and filler words', () => {
    expect(roleWords('Senior Software Developer (m/w/d) - Remote')).toEqual(new Set(['software', 'engineer']));
    expect(roleWords('Quality Assurance Tester')).toEqual(new Set(['test']));
  });

  it('finds dictionary titles in text', () => {
    expect(
      titleMatcher()
        .find('Worked as Data Analyst, then Data Scientist')
        .map((h) => h.name),
    ).toEqual(['Data Analyst', 'Data Scientist']);
  });
});

describe('languages and places', () => {
  it('reads CEFR and plain-word levels', () => {
    expect(levelIn('German (B2)')).toBe('B2');
    expect(levelIn('Spanish - mother tongue')).toBe('native');
    expect(levelIn('French: fluent')).toBe('C1');
    expect(levelIn('Dutch, basic')).toBe('A1');
    expect(levelIn('Italian')).toBeUndefined();
  });

  it('maps country names to codes', () => {
    expect(countryCodeOf('Germany')).toBe('DE');
    expect(countryCodeOf('Atlantis')).toBeUndefined();
  });
});
