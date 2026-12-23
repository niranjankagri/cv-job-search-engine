import { readFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { docxToText } from '../../src/cv/docx';
import { parseProfile } from '../../src/cv/profile-parser';
import { atsReport } from '../../src/resume/ats';
import { letterBlocks, resumeBlocks } from '../../src/resume/blocks';
import { compareResumes } from '../../src/resume/compare';
import { blocksToDocx, resumeToDocx } from '../../src/resume/docx-writer';
import { blocksToPdf, UnsupportedTextError } from '../../src/resume/pdf-writer';
import { readRequirement } from '../../src/resume/requirement';
import { resumeToText, type Resume } from '../../src/resume/resume';
import { originalResume, tailorResume } from '../../src/resume/tailor';
import { inTemplateOrder, templateOf, TEMPLATES, type TemplateId } from '../../src/resume/templates';
import { sampleCv } from '../builders/fixtures';
import { TODAY } from '../builders/job-builder';
import { aTarget } from '../builders/target-builder';

const cvText = sampleCv('software-tester');
const profile = parseProfile(cvText, TODAY);
const original = originalResume(cvText, profile);
const target = aTarget('Performance Tester')
  .asking('Requirements:\n- JMeter\n- Postman\n- Kubernetes\nNice to have: Docker')
  .build();
const tailored = tailorResume(cvText, profile, target).resume;
const ids = Object.keys(TEMPLATES) as TemplateId[];

/** Reads the text of a PDF the way a parser does, with the library the app reads CVs with. */
async function pdfText(bytes: Uint8Array): Promise<{ text: string; pages: number }> {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const document = await getDocument({ data: bytes.slice(), verbosity: 0 }).promise;
  const lines: string[] = [];
  for (let n = 1; n <= document.numPages; n++) {
    const content = await (await document.getPage(n)).getTextContent();
    lines.push(...content.items.map((item) => ('str' in item ? item.str : '')));
  }
  return { text: lines.join(' ').replace(/\s+/g, ' '), pages: document.numPages };
}

describe('the CV as a resume', () => {
  it('keeps every section and line of the CV', () => {
    expect(original.sections.map((s) => s.kind)).toEqual(['summary', 'skills', 'experience', 'education', 'languages']);
    expect(original.name).toBe('Alex Morgan');
    for (const words of ['Northwind Software', 'REST Assured', 'University of Pune', 'Marathi'])
      expect(resumeToText(original)).toContain(words);
  });

  it('a hidden section stays in the data and leaves every document', () => {
    const hidden: Resume = {
      ...original,
      sections: original.sections.map((s) => (s.kind === 'education' ? { ...s, hidden: true } : s)),
    };
    expect(resumeToText(hidden)).not.toContain('University of Pune');
    expect(resumeBlocks(hidden).some((b) => b.text.includes('University of Pune'))).toBe(false);
  });
});

describe('templates', () => {
  it('order the sections, keep all of them, and are readable colours', () => {
    const order = (id: TemplateId) => inTemplateOrder(original, id).sections.map((s) => s.kind);
    expect(order('technical').slice(0, 2)).toEqual(['skills', 'summary']);
    expect(order('leadership').slice(0, 2)).toEqual(['summary', 'experience']);
    expect(order('european').indexOf('languages')).toBeLessThan(order('european').indexOf('skills'));
    for (const id of ids) {
      expect(order(id)).toHaveLength(original.sections.length);
      expect(TEMPLATES[id].accent).toMatch(/^[0-9A-F]{6}$/);
    }
    expect(templateOf('unknown')).toBe(TEMPLATES.modern);
  });

  it.each(ids)('%s: Word and PDF hold the whole text', async (id) => {
    const resume = inTemplateOrder(original, id);
    const word = await docxToText(resumeToDocx(resume, TEMPLATES[id]));
    const { text } = await pdfText(await blocksToPdf(resumeBlocks(resume), TEMPLATES[id], 'Resume'));
    for (const { kind, text: line } of resumeBlocks(resume)) {
      expect(word).toContain(line);
      const printed = kind === 'heading' && TEMPLATES[id].capitals ? line.toUpperCase() : line;
      expect(text).toContain(printed.replace(/\s+/g, ' '));
    }
  });
});

describe('PDF', () => {
  it('is A4, selectable, with page breaks that keep a heading with its text', async () => {
    const long: Resume = {
      ...original,
      sections: Array.from({ length: 14 }, (_, i) => ({
        kind: 'other' as const,
        heading: `Heading ${i}`,
        lines: Array.from({ length: 6 }, (_, n) => ({ kind: 'bullet' as const, text: `Line ${i}.${n} of the text` })),
      })),
    };
    const bytes = await blocksToPdf(resumeBlocks(long), TEMPLATES.modern, 'Resume');
    const document = await PDFDocument.load(bytes);
    expect(document.getPageCount()).toBeGreaterThan(1);
    expect(document.getPage(0).getSize()).toEqual({ width: 595.28, height: 841.89 });
    expect(document.getTitle()).toBe('Resume');
    expect((await pdfText(bytes)).text).toContain('Line 13.5 of the text');
  });

  it('cuts a word that is longer than the line instead of losing it', async () => {
    const address = `https://example.com/${'a'.repeat(200)}`;
    const { text } = await pdfText(await blocksToPdf([{ kind: 'text', text: address }], TEMPLATES.ats, 'x'));
    expect(text.replace(/ /g, '')).toBe(address);
  });

  it('writes accents, and says so when a letter is not in the fonts', async () => {
    const accents = [{ kind: 'text' as const, text: 'Zoë Müller – “Köln” 40 €' }];
    expect((await pdfText(await blocksToPdf(accents, TEMPLATES.modern, 'x'))).text).toContain('Zoë Müller');
    await expect(blocksToPdf([{ kind: 'text', text: 'Łukasz' }], TEMPLATES.modern, 'x')).rejects.toThrow(
      UnsupportedTextError,
    );
  });

  it.each(['modern', 'leadership'] as const)(
    '%s: writes other European alphabets, with only the letters it needs',
    async (id) => {
      const text = 'Łukasz Dvořák, Çağrı, Ελένη, Наталія, Nguyễn Thị Minh: efficient office';
      const bytes = await blocksToPdf(
        [
          { kind: 'heading', text },
          { kind: 'text', text },
        ],
        TEMPLATES[id],
        'x',
        async (file) => new Uint8Array(readFileSync(`public/fonts/${file}.ttf`)),
      );
      const written = (await pdfText(bytes)).text;
      // Exactly: a tracking system must not read "effịcịent" because a name has an "ị".
      expect(written.split(text)).toHaveLength(3);
      expect(bytes.length).toBeLessThan(120_000);
    },
  );

  it('refuses scripts it would print wrongly, also with the larger fonts', async () => {
    const load = async (file: string) => new Uint8Array(readFileSync(`public/fonts/${file}.ttf`));
    for (const name of ['निरंजन', 'محمد', '中文'])
      await expect(blocksToPdf([{ kind: 'text', text: name }], TEMPLATES.modern, 'x', load)).rejects.toThrow(
        'Use "Print or save as PDF" or Word instead',
      );
  });

  it('letters: paragraphs apart, address lines together', async () => {
    const blocks = letterBlocks('Alex\nPune\n\nDear Dr Lee,\n\n- One\n- Two');
    expect(blocks.map((b) => b.kind)).toEqual(['contact', 'paragraph', 'paragraph', 'contact', 'paragraph']);
    expect(await docxToText(blocksToDocx(blocks))).toContain('Dear Dr Lee,');
  });
});

describe('original and tailored side by side', () => {
  it('finds moved, changed, added and removed lines', () => {
    const lines = (...texts: string[]) => texts.map((text) => ({ kind: 'bullet' as const, text }));
    const section = (...texts: string[]) => ({
      ...original,
      sections: [{ kind: 'experience' as const, heading: 'Work', lines: lines(...texts) }],
    });
    const [result] = compareResumes(
      section('Tested the web shop', 'Wrote reports', 'Trained two colleagues', 'Made coffee'),
      section('Trained two colleagues', 'Tested the web shop', 'Wrote weekly reports', 'Speaks at meetups'),
    );
    expect(result?.lines.map((l) => [l.text, l.change])).toEqual([
      ['Trained two colleagues', 'moved'],
      ['Tested the web shop', 'same'],
      ['Wrote weekly reports', 'changed'],
      ['Speaks at meetups', 'added'],
    ]);
    expect(result?.removed).toEqual(['Made coffee']);
  });

  it('an untouched resume has no changes; hidden sections are left out', () => {
    expect(compareResumes(original, original).every((s) => s.removed.length === 0)).toBe(true);
    expect(
      compareResumes(original, original)
        .flatMap((s) => s.lines)
        .every((l) => l.change === 'same'),
    ).toBe(true);
    const none = { ...original, sections: original.sections.map((s) => ({ ...s, hidden: true })) };
    expect(compareResumes(original, none)).toEqual([]);
  });

  it('tailoring adds no line the CV does not have, except the headline', () => {
    const added = compareResumes(original, tailored)
      .filter((s) => !/skills|summary/i.test(s.heading))
      .flatMap((s) => s.lines)
      .filter((l) => l.change === 'added');
    expect(added).toEqual([]);
  });
});

describe('ATS estimate', () => {
  const report = (resume: Resume, job = target) => atsReport(resume, readRequirement(job, profile), job, TODAY);
  const category = (id: string, resume: Resume = original) => report(resume).categories.find((c) => c.id === id);

  it('names what is missing, what is proven and what is only listed', () => {
    const result = report(original);
    expect(result.missingMandatory).toEqual(['Kubernetes']);
    expect(result.provenSkills).toEqual(expect.arrayContaining(['JMeter', 'Postman']));
    expect(result.score).toBeGreaterThan(40);
    expect(result.score).toBeLessThan(100);
  });

  it('an optional skill never counts as a missing mandatory one', () => {
    const job = aTarget('Tester').asking('Requirements: Java. Nice to have: Ruby.').build();
    expect(report(original, job).missingMandatory).toEqual([]);
    expect(report(original, job).missingKeywords).toEqual(['Ruby']);
  });

  it('adding the missing required skill raises the score', () => {
    const better: Resume = {
      ...original,
      sections: original.sections.map((s) =>
        s.kind === 'skills' ? { ...s, lines: [...s.lines, { kind: 'text', text: 'Kubernetes' }] } : s,
      ),
    };
    expect(report(better).score).toBeGreaterThan(report(original).score);
  });

  it('finds missing contact details, sections, mixed dates, repeated and very long lines, symbols', () => {
    expect(category('contact')?.score).toBe(1);
    expect(category('contact', { ...original, contact: ['Pune'] })?.improve[0]).toContain('an e-mail address');
    const few = { ...original, sections: original.sections.filter((s) => s.kind !== 'education') };
    expect(category('headings', few)?.improve).toEqual(['No section for Education']);
    const work = (...texts: string[]): Resume => ({
      ...original,
      sections: [
        {
          kind: 'experience',
          heading: 'Experience',
          lines: [
            { kind: 'detail', text: 'Mar 2021 - Present' },
            { kind: 'detail', text: '01/2019 - 02/2021' },
            ...texts.map((text) => ({ kind: 'bullet' as const, text })),
          ],
        },
      ],
    });
    expect(category('dates', work('x'))?.improve[0]).toContain('different ways');
    expect(category('duplicates', work('Same thing.', 'same thing'))?.improve[0]).toContain('Said twice');
    expect(category('readability', work(`★ ${'word '.repeat(60)}`))?.improve).toHaveLength(3);
    expect(category('achievements', work('Did things'))?.improve[0]).toContain('with a number');
  });

  it('what cannot be judged is left out, not counted as zero', () => {
    const none = { title: '', company: '', text: '' };
    expect(report(original, none).categories.map((c) => c.id)).not.toContain('mandatory');
    expect(report(original, none).categories.map((c) => c.id)).not.toContain('role');
  });
});
