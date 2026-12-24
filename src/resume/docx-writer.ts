/**
 * Resume or letter -> Word file (.docx). One column, real headings and real bullet lists, no tables or text boxes: the layout
 * that applicant tracking systems read without mistakes.
 */
import { resumeBlocks, type BlockKind, type TextBlock } from './blocks';
import type { Resume } from './resume';
import { templateOf, type Template } from './templates';
import { zip } from './zip';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const OFFICE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const TYPES = 'application/vnd.openxmlformats-officedocument.wordprocessingml';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

export const DOCX_MIME = `${TYPES}.document`;

/** Text for XML: special characters escaped, control characters (not allowed in XML at all) removed. */
export const escapeXml = (text: string): string =>
  text
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const paragraph = (style: string, text: string): string =>
  `<w:p><w:pPr><w:pStyle w:val="${style}"/></w:pPr><w:r><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`;

const STYLE_OF: Readonly<Record<BlockKind, string>> = {
  title: 'Title',
  subtitle: 'Subtitle',
  contact: 'Contact',
  heading: 'Heading1',
  entry: 'Entry',
  detail: 'Detail',
  bullet: 'ListBullet',
  text: 'Normal',
  paragraph: 'Letter',
};

function documentXml(blocks: readonly TextBlock[]): string {
  const paragraphs = blocks.map((block) => paragraph(STYLE_OF[block.kind], block.text));
  // A4 with 2 cm margins (sizes in twentieths of a point).
  const page =
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr>';
  return `${XML}<w:document xmlns:w="${W}"><w:body>${paragraphs.join('')}${page}</w:body></w:document>`;
}

/** One paragraph style. `size` is in half-points; `next`-style details are left to Word's defaults. */
const style = (id: string, name: string, paragraphXml: string, runXml: string): string =>
  `<w:style w:type="paragraph" w:styleId="${id}"${id === 'Normal' ? ' w:default="1"' : ''}><w:name w:val="${name}"/>${
    id === 'Normal' ? '' : '<w:basedOn w:val="Normal"/>'
  }<w:qFormat/><w:pPr>${paragraphXml}</w:pPr><w:rPr>${runXml}</w:rPr></w:style>`;

/** Word counts in half-points. */
const size = (points: number): string => `<w:sz w:val="${Math.round(points * 2)}"/>`;

function stylesXml({ accent, font, nameSize, headingSize, textSize, capitals, line, centered }: Template): string {
  const face = font === 'serif' ? 'Cambria' : 'Calibri';
  const color = `<w:color w:val="${accent}"/>`;
  const centre = centered ? '<w:jc w:val="center"/>' : '';
  const border = line ? `<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="${accent}"/></w:pBdr>` : '';
  const styles = [
    style('Normal', 'Normal', '<w:widowControl/><w:spacing w:after="60"/>', ''),
    style('Title', 'Title', `<w:spacing w:after="0"/>${centre}`, `<w:b/>${color}${size(nameSize)}`),
    style('Subtitle', 'Subtitle', `<w:spacing w:after="40"/>${centre}`, size(textSize + 2)),
    style('Contact', 'Contact', `<w:spacing w:after="0"/>${centre}`, '<w:color w:val="444444"/>'),
    style(
      'Heading1',
      'heading 1',
      `<w:keepNext/>${border}<w:spacing w:before="240" w:after="80"/><w:outlineLvl w:val="0"/>`,
      `<w:b/>${capitals ? '<w:caps/>' : ''}${color}${size(headingSize)}`,
    ),
    style('Entry', 'Entry', '<w:keepNext/><w:spacing w:before="100" w:after="0"/>', '<w:b/>'),
    style('Detail', 'Detail', '<w:keepNext/><w:spacing w:after="40"/>', '<w:color w:val="444444"/>'),
    style(
      'ListBullet',
      'List Bullet',
      '<w:keepLines/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr><w:spacing w:after="30"/>',
      '',
    ),
    style('Letter', 'Letter', '<w:spacing w:after="200" w:line="276" w:lineRule="auto"/>', ''),
  ].join('');
  return `${XML}<w:styles xmlns:w="${W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${face}" w:hAnsi="${face}" w:cs="${face}"/>${size(textSize)}</w:rPr></w:rPrDefault></w:docDefaults>${styles}</w:styles>`;
}

const NUMBERING = `${XML}<w:numbering xmlns:w="${W}"><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="360" w:hanging="240"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`;

const RELATIONSHIPS = 'http://schemas.openxmlformats.org/package/2006/relationships';

export const resumeToDocx = (resume: Resume, template?: Template): Uint8Array<ArrayBuffer> =>
  blocksToDocx(resumeBlocks(resume), template);

export function blocksToDocx(blocks: readonly TextBlock[], template = templateOf(undefined)): Uint8Array<ArrayBuffer> {
  return zip({
    '[Content_Types].xml': `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${TYPES}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${TYPES}.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="${TYPES}.numbering+xml"/></Types>`,
    '_rels/.rels': `${XML}<Relationships xmlns="${RELATIONSHIPS}"><Relationship Id="rId1" Type="${OFFICE}/officeDocument" Target="word/document.xml"/></Relationships>`,
    'word/_rels/document.xml.rels': `${XML}<Relationships xmlns="${RELATIONSHIPS}"><Relationship Id="rId1" Type="${OFFICE}/styles" Target="styles.xml"/><Relationship Id="rId2" Type="${OFFICE}/numbering" Target="numbering.xml"/></Relationships>`,
    'word/document.xml': documentXml(blocks),
    'word/styles.xml': stylesXml(template),
    'word/numbering.xml': NUMBERING,
  });
}
