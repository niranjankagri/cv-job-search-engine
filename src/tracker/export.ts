/**
 * Applications as a table for Excel, Google Sheets or LibreOffice.
 *
 * Titles and descriptions come from other sites. A cell that starts with "=", "+", "-" or "@" would run as a formula
 * when the file is opened, so the CSV puts an apostrophe before it. The Excel file marks every cell as text instead.
 */
import { sourceInfo } from '../jobs/source-factory';
import { safeUrl } from '../jobs/valid-job';
import { zip } from '../resume/zip';
import { STATUS_LABEL, type Application, type Applications } from './application';

const COLUMNS: ReadonlyArray<readonly [heading: string, width: number, value: (a: Application) => string]> = [
  ['Title', 34, (a) => a.job.title],
  ['Company', 24, (a) => a.job.company],
  ['Status', 20, (a) => STATUS_LABEL[a.status]],
  ['Applied on', 12, (a) => a.appliedOn ?? ''],
  ['Interviews', 20, (a) => (a.interviews ?? []).map((at) => at.replace('T', ' ')).join('; ')],
  ['Follow up on', 12, (a) => a.followUpOn ?? ''],
  ['Location', 24, (a) => a.job.location],
  ['Salary offered', 24, (a) => a.job.salary ?? ''],
  ['Salary expected', 18, (a) => a.salaryExpectation ?? ''],
  ['Recruiter', 24, (a) => a.recruiter ?? ''],
  ['Resume', 24, (a) => a.resumeVersion ?? ''],
  ['Cover letter', 24, (a) => a.letterVersion ?? ''],
  ['Notes', 40, (a) => a.notes ?? ''],
  ['Feedback', 40, (a) => a.feedback ?? ''],
  ['Found on', 18, (a) => (a.job.source === 'manual' ? 'Entered by hand' : sourceInfo(a.job.source).name)],
  ['Link', 40, (a) => safeUrl(a.job.url) ?? ''],
  ['History', 50, (a) => a.history.map((c) => `${c.at.slice(0, 10)} ${STATUS_LABEL[c.status]}`).join('; ')],
];

const rows = (applications: Applications): string[][] => [
  COLUMNS.map(([heading]) => heading),
  ...Object.values(applications)
    .sort((a, b) => (b.history.at(-1)?.at ?? '').localeCompare(a.history.at(-1)?.at ?? ''))
    .map((application) => COLUMNS.map(([, , value]) => value(application))),
];

/** Leading spaces and control characters do not stop a spreadsheet from reading a formula. */
export const neutralised = (cell: string): string => (/^[\s\u0000-\u001F]*[=+\-@]/.test(cell) ? `'${cell}` : cell);

export function applicationsToCsv(applications: Applications): string {
  const quoted = (cell: string) => `"${neutralised(cell).replace(/"/g, '""')}"`;
  // The mark at the start tells Excel that the file is UTF-8.
  return `\uFEFF${rows(applications)
    .map((row) => row.map(quoted).join(','))
    .join('\r\n')}\r\n`;
}

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';

/** Excel refuses control characters and cells of more than 32,767 characters. */
const escape = (text: string): string =>
  text
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .slice(0, 32_000)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

export function applicationsToXlsx(applications: Applications): Uint8Array<ArrayBuffer> {
  const table = rows(applications);
  const cell = (text: string, header: boolean) =>
    `<c t="inlineStr"${header ? ' s="1"' : ''}><is><t xml:space="preserve">${escape(text)}</t></is></c>`;
  const last = `${String.fromCharCode(64 + COLUMNS.length)}${table.length}`;
  const sheet = `${XML}<worksheet xmlns="${MAIN}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${COLUMNS.map(
    ([, width], i) => `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`,
  ).join('')}</cols><sheetData>${table
    .map((row, i) => `<row>${row.map((text) => cell(text, i === 0)).join('')}</row>`)
    .join('')}</sheetData><autoFilter ref="A1:${last}"/></worksheet>`;
  return zip({
    '[Content_Types].xml': `${XML}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    '_rels/.rels': `${XML}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${XML}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets><sheet name="Applications" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${XML}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `${XML}<styleSheet xmlns="${MAIN}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="49" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/></cellXfs></styleSheet>`,
    'xl/worksheets/sheet1.xml': sheet,
  });
}
