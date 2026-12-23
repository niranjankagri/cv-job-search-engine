/**
 * Resume or letter -> PDF with selectable text, A4, 2 cm margins. pdf-lib and this file load only when a PDF is asked
 * for. The PDF's built-in fonts know the letters of Western Europe only; for other names (Łukasz, Dvořák, हिन्दी) the
 * browser's own print dialog is the better way, and the caller is told so with UnsupportedTextError.
 */
import { PDFDocument, rgb, StandardFonts, type PDFFont } from 'pdf-lib';
import type { TextBlock } from './blocks';
import type { Template } from './templates';

export const PDF_MIME = 'application/pdf';

const PAGE = { width: 595.28, height: 841.89, margin: 56.7 } as const;

export class UnsupportedTextError extends Error {
  constructor(characters: string) {
    super(`The PDF fonts have no ${characters}. Use "Print or save as PDF" or Word instead.`);
    this.name = 'UnsupportedTextError';
  }
}

/** Look-alikes the fonts have, for characters they do not. */
const plain = (text: string): string =>
  text
    .replace(/[\u00A0\u2007\u2009\u202F]/g, ' ')
    .replace(/[\u2010\u2011\u2212]/g, '-')
    .replace(/[\u200B\uFEFF\u0000-\u001F]/g, '');

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  const fits = (candidate: string) => font.widthOfTextAtSize(candidate, size) <= width;
  for (let word of text.split(/ +/)) {
    if (fits(line ? `${line} ${word}` : word)) {
      line = line ? `${line} ${word}` : word;
      continue;
    }
    if (line) lines.push(line);
    // A word longer than the line (an address) is cut, or it would run off the page.
    while (!fits(word)) {
      let end = word.length - 1;
      while (end > 1 && !fits(word.slice(0, end))) end -= 1;
      lines.push(word.slice(0, end));
      word = word.slice(end);
    }
    line = word;
  }
  if (line) lines.push(line);
  return lines;
}

const colour = (hex: string) => {
  const part = (at: number) => parseInt(hex.slice(at, at + 2), 16) / 255;
  return rgb(part(0), part(2), part(4));
};

export async function blocksToPdf(
  blocks: readonly TextBlock[],
  template: Template,
  title: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const document = await PDFDocument.create();
  document.setTitle(title);
  const serif = template.font === 'serif';
  const regular = await document.embedFont(serif ? StandardFonts.TimesRoman : StandardFonts.Helvetica);
  const bold = await document.embedFont(serif ? StandardFonts.TimesRomanBold : StandardFonts.HelveticaBold);
  const known = new Set(regular.getCharacterSet());
  const unknown = new Set(
    [...blocks.map((block) => plain(block.text)).join('')].filter((c) => !known.has(c.codePointAt(0) ?? 0)),
  );
  if (unknown.size > 0) throw new UnsupportedTextError([...unknown].slice(0, 5).join(' '));

  const accent = colour(template.accent);
  const [ink, soft] = [rgb(0.1, 0.1, 0.1), rgb(0.27, 0.27, 0.27)];
  const { textSize } = template;
  const styles = {
    title: { font: bold, size: template.nameSize, color: accent, before: 0, after: 2, indent: 0 },
    subtitle: { font: regular, size: textSize + 2, color: ink, before: 0, after: 2, indent: 0 },
    contact: { font: regular, size: textSize, color: soft, before: 0, after: 1, indent: 0 },
    heading: { font: bold, size: template.headingSize, color: accent, before: 11, after: 5, indent: 0 },
    entry: { font: bold, size: textSize, color: ink, before: 5, after: 1, indent: 0 },
    detail: { font: regular, size: textSize, color: soft, before: 0, after: 2, indent: 0 },
    bullet: { font: regular, size: textSize, color: ink, before: 0, after: 2, indent: 12 },
    text: { font: regular, size: textSize, color: ink, before: 0, after: 3, indent: 0 },
    paragraph: { font: regular, size: textSize, color: ink, before: 0, after: 9, indent: 0 },
  } as const;

  const width = PAGE.width - 2 * PAGE.margin;
  let page = document.addPage([PAGE.width, PAGE.height]);
  let y = PAGE.height - PAGE.margin;
  const newPage = () => {
    page = document.addPage([PAGE.width, PAGE.height]);
    y = PAGE.height - PAGE.margin;
  };

  blocks.forEach((block, i) => {
    const style = styles[block.kind];
    const text = plain(block.kind === 'heading' && template.capitals ? block.text.toUpperCase() : block.text);
    const lines = wrap(text, style.font, style.size, width - style.indent);
    const height = style.size * 1.32;
    // Headings and job titles stay with what follows them.
    const keep = block.kind === 'heading' || block.kind === 'entry' || block.kind === 'detail' ? 3 : 0;
    const needed = style.before + height * (Math.min(lines.length, 2) + keep);
    if (i > 0 && y - needed < PAGE.margin) newPage();
    else if (i > 0) y -= style.before;
    lines.forEach((line, n) => {
      if (y - height < PAGE.margin) newPage();
      y -= height;
      const centred = template.centered && ['title', 'subtitle', 'contact'].includes(block.kind);
      const x = centred
        ? (PAGE.width - style.font.widthOfTextAtSize(line, style.size)) / 2
        : PAGE.margin + style.indent;
      if (block.kind === 'bullet' && n === 0)
        page.drawText('\u2022', { x: PAGE.margin + 2, y, size: style.size, font: regular, color: ink });
      page.drawText(line, { x, y, size: style.size, font: style.font, color: style.color });
    });
    if (block.kind === 'heading' && template.line) {
      page.drawLine({
        start: { x: PAGE.margin, y: y - 3 },
        end: { x: PAGE.width - PAGE.margin, y: y - 3 },
        thickness: 0.75,
        color: accent,
      });
    }
    y -= style.after;
  });
  return new Uint8Array(await document.save());
}
