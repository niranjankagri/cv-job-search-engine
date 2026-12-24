/** The responsibilities a posting lists under a heading of their own. */
const HEADING =
  /^(?:(?:key|your|main|the|core|day-to-day)\s+)*(?:responsibilit\w*|duties|tasks|role|mission|what (?:you(?:'ll| will| would)?(?: be)? do(?:ing)?)|aufgaben|ihre aufgaben|deine aufgaben|arbetsuppgifter)(?:\s+(?:and|&|include|at|in)\b.{0,40})?\s*[:?]?$/i;
const MARK = /^[\s•*·–-]+/;
/** A short line without an end mark, or one that ends with a colon, starts the next part. */
const isHeading = (line: string): boolean => /:$/.test(line) || (line.length <= 45 && !/[.;,]$/.test(line));

export function readDuties(description: string): string[] {
  const duties: string[] = [];
  let inside = false;
  for (const raw of description.split('\n')) {
    const marked = /^\s*[•*·–-]\s+/.test(raw);
    const line = raw.replace(MARK, '').trim();
    if (!line) continue;
    if (!marked && HEADING.test(line)) {
      inside = true;
    } else if (inside && !marked && isHeading(line)) {
      inside = false;
    } else if (inside) {
      duties.push(line);
    }
  }
  return duties.slice(0, 25);
}
