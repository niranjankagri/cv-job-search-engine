import { describe, expect, it } from 'vitest';
import { documentXmlToText, docxToText, DocxError } from '../../src/cv/docx';
import { piecesToLines } from '../../src/cv/pdf';
import { parseProfile } from '../../src/cv/profile-parser';
import { extractText, readerFor, UnsupportedFileError } from '../../src/cv/text-extractor';
import { binaryFixture, sampleCv } from '../builders/fixtures';
import { TODAY } from '../builders/job-builder';

describe('docx', () => {
  it('reads a real .docx (deflate-compressed) into the same profile as the text version', async () => {
    const text = await docxToText(binaryFixture('cv/marketing-manager.docx'));
    expect(text.split('\n')[0]).toBe('Sam Okafor');
    expect(parseProfile(text, TODAY)).toEqual(parseProfile(sampleCv('marketing-manager'), TODAY));
  });

  it('turns paragraphs, tabs and breaks into text and decodes entities', () => {
    const xml =
      '<w:p><w:r><w:t>A &amp; B</w:t><w:tab/><w:t>C</w:t><w:br/><w:t>D</w:t></w:r></w:p><w:p><w:r><w:t>E</w:t></w:r></w:p>';
    expect(documentXmlToText(xml)).toBe('A & B\tC\nD\nE');
  });

  it('refuses a file that is not a .docx', async () => {
    await expect(docxToText(new TextEncoder().encode('just text, no zip at all'))).rejects.toThrow(DocxError);
    await expect(docxToText(binaryFixture('cv/marketing-manager.pdf'))).rejects.toThrow('no ZIP directory');
  });
});

describe('pdf text layout', () => {
  it('starts a new line when the text moves down, and at end-of-line markers', () => {
    const piece = (str: string, y: number, hasEOL = false) => ({ str, transform: [1, 0, 0, 1, 0, y], hasEOL });
    expect(
      piecesToLines([piece('Sam ', 800), piece('Okafor', 800), piece('Skills', 770, true), piece('SEO', 750)]),
    ).toBe('Sam Okafor\nSkills\nSEO');
  });
});

describe('text extractor', () => {
  it('chooses the reader by extension', () => {
    expect(() => readerFor('cv.pages')).toThrow(UnsupportedFileError);
    expect(readerFor('CV.DOCX')).toBeTypeOf('function');
  });

  it('reads text files and rejects empty or huge ones', async () => {
    expect(await extractText(new File([sampleCv('nurse')], 'cv.md'))).toContain('Maria Jensen');
    await expect(extractText(new File(['  '], 'cv.txt'))).rejects.toThrow('No text found');
    const huge = { name: 'big.pdf', size: 11 * 1024 * 1024, arrayBuffer: async () => new ArrayBuffer(0) };
    await expect(extractText(huge)).rejects.toThrow('larger than 10 MB');
  });
});
