/**
 * Resume -> Word file (.docx). One column, real headings and real bullet lists, no tables or text boxes: the layout
 * that applicant tracking systems read without mistakes.
 */
import { filledSections, type LineKind, type Resume } from './resume';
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

const STYLE_OF: Readonly<Record<LineKind, string>> = {
  entry: 'Entry',
  detail: 'Detail',
  bullet: 'ListBullet',
  text: 'Normal',
};

function documentXml(resume: Resume): string {
  const header = [
    resume.name ? paragraph('Title', resume.name) : '',
    resume.headline ? paragraph('Subtitle', resume.headline) : '',
    ...resume.contact.map((line) => paragraph('Contact', line)),
  ];
  const sections = filledSections(resume).flatMap((section) => [
    paragraph('Heading1', section.heading),
    ...section.lines.map((line) => paragraph(STYLE_OF[line.kind], line.text)),
  ]);
  // A4 with 2 cm margins (sizes in twentieths of a point).
  const page =
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr>';
  return `${XML}<w:document xmlns:w="${W}"><w:body>${[...header, ...sections].join('')}${page}</w:body></w:document>`;
}

/** One paragraph style. `size` is in half-points; `next`-style details are left to Word's defaults. */
const style = (id: string, name: string, paragraphXml: string, runXml: string): string =>
  `<w:style w:type="paragraph" w:styleId="${id}"${id === 'Normal' ? ' w:default="1"' : ''}><w:name w:val="${name}"/>${
    id === 'Normal' ? '' : '<w:basedOn w:val="Normal"/>'
  }<w:qFormat/><w:pPr>${paragraphXml}</w:pPr><w:rPr>${runXml}</w:rPr></w:style>`;

const STYLES = `${XML}<w:styles xmlns:w="${W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="21"/></w:rPr></w:rPrDefault></w:docDefaults>${[
  style('Normal', 'Normal', '<w:spacing w:after="60"/>', ''),
  style('Title', 'Title', '<w:spacing w:after="0"/>', '<w:b/><w:color w:val="234E70"/><w:sz w:val="40"/>'),
  style('Subtitle', 'Subtitle', '<w:spacing w:after="40"/>', '<w:sz w:val="25"/>'),
  style('Contact', 'Contact', '<w:spacing w:after="0"/>', '<w:color w:val="444444"/>'),
  style(
    'Heading1',
    'heading 1',
    '<w:keepNext/><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="234E70"/></w:pBdr><w:spacing w:before="240" w:after="80"/><w:outlineLvl w:val="0"/>',
    '<w:b/><w:color w:val="234E70"/><w:sz w:val="25"/>',
  ),
  style('Entry', 'Entry', '<w:keepNext/><w:spacing w:before="100" w:after="0"/>', '<w:b/>'),
  style('Detail', 'Detail', '<w:keepNext/><w:spacing w:after="40"/>', '<w:color w:val="444444"/>'),
  style(
    'ListBullet',
    'List Bullet',
    '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr><w:spacing w:after="30"/>',
    '',
  ),
].join('')}</w:styles>`;

const NUMBERING = `${XML}<w:numbering xmlns:w="${W}"><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="360" w:hanging="240"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`;

const RELATIONSHIPS = 'http://schemas.openxmlformats.org/package/2006/relationships';

export function resumeToDocx(resume: Resume): Uint8Array<ArrayBuffer> {
  return zip({
    '[Content_Types].xml': `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${TYPES}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${TYPES}.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="${TYPES}.numbering+xml"/></Types>`,
    '_rels/.rels': `${XML}<Relationships xmlns="${RELATIONSHIPS}"><Relationship Id="rId1" Type="${OFFICE}/officeDocument" Target="word/document.xml"/></Relationships>`,
    'word/_rels/document.xml.rels': `${XML}<Relationships xmlns="${RELATIONSHIPS}"><Relationship Id="rId1" Type="${OFFICE}/styles" Target="styles.xml"/><Relationship Id="rId2" Type="${OFFICE}/numbering" Target="numbering.xml"/></Relationships>`,
    'word/document.xml': documentXml(resume),
    'word/styles.xml': STYLES,
    'word/numbering.xml': NUMBERING,
  });
}
