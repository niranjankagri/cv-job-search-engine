/** Benefits a posting names, in a few fixed words, so that two postings can be compared. */
const BENEFITS: ReadonlyArray<readonly [string, RegExp]> = [
  ['Flexible hours', /\bflexible (?:working )?(?:hours|time|schedule)|\bflexitime\b|\bgleitzeit\b/i],
  [
    'Extra or unlimited holidays',
    /\bunlimited (?:pto|vacation|holidays?|paid time off)|\b(?:2[5-9]|3\d) (?:vacation |holiday |paid )?(?:days|holidays)\b[^.\n]{0,25}\b(?:vacation|holidays?|leave|off|urlaub)?/i,
  ],
  ['Learning budget', /\b(?:learning|training|education|conference|development) (?:budget|allowance|stipend)\b/i],
  ['Health insurance', /\b(?:health|medical|dental)(?:care)? (?:insurance|cover\w*|plan|benefits?)\b/i],
  ['Pension', /\b(?:pension|401\(?k\)?|retirement plan|altersvorsorge)\b/i],
  ['Shares or options', /\b(?:stock options?|equity|shares|esop|rsus?)\b/i],
  ['Bonus', /\b(?:annual|performance|yearly|signing|sign-on) bonus\b|\bbonus (?:scheme|plan|payments?)\b/i],
  ['Parental leave', /\b(?:parental|maternity|paternity) leave\b/i],
  ['Home office budget', /\b(?:home[- ]office|equipment|workspace|remote work) (?:budget|allowance|stipend)\b/i],
  ['Travel paid', /\b(?:commut\w+|travel|transport) (?:allowance|pass|costs? (?:covered|paid))|\bjobticket\b/i],
  ['Fitness', /\b(?:gym|fitness|wellness|urban sports)\b[^.\n]{0,20}\b(?:membership|allowance|budget|club|pass)\b/i],
];

export const benefitsOf = (text: string): string[] =>
  BENEFITS.filter(([, regex]) => regex.test(text)).map(([name]) => name);
