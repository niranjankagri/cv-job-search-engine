/**
 * Families of roles, to tell jobs apart that only share a word. "Automation Engineer" can mean test automation, a
 * factory's control systems, office robots (RPA) or AI workflows, and a "Tester" can test software, circuit boards,
 * steel or blood: professions with little in common.
 *
 * The title decides when it is clear. A title that several professions use ("Tester", "Quality Engineer", "Automation
 * Engineer") is decided by the vocabulary of the text around it, and so is a title that is not known at all, when the
 * text is clear enough.
 */
export type RoleFamily =
  | 'software-testing'
  | 'industrial-automation'
  | 'process-automation'
  | 'ai-automation'
  | 'product-quality'
  | 'material-testing'
  | 'laboratory'
  | 'software-development'
  | 'devops'
  | 'data'
  | 'security'
  | 'design'
  | 'product-project'
  | 'marketing'
  | 'sales'
  | 'support'
  | 'finance'
  | 'hr'
  | 'nursing'
  | 'medicine'
  | 'teaching'
  | 'mechanical'
  | 'electrical'
  | 'construction'
  | 'logistics'
  | 'hospitality'
  | 'legal'
  | 'administration';

/** First match wins, so the specific families stand before the general ones. */
const BY_TITLE: ReadonlyArray<[RoleFamily, RegExp]> = [
  ['process-automation', /\b(?:rpa|robotic process|uipath|blue prism|automation anywhere|power automate)\b/i],
  [
    'material-testing',
    /\bnon-?\s?destructive\b|\b(?:ndt|nde|ndi)\b|\b(?:ultrasonic|radiographic?|eddy current|magnetic particle|materials?|weld(?:ing)?|concrete|soil) (?:test(?:ing|er)?|inspect(?:ion|or))\b|\bmetallurg\w*/i,
  ],
  [
    'laboratory',
    /\b(?:lab|laboratory)\b.*\b(?:technicians?|scientists?|analysts?|assistants?|technologists?|managers?|testers?)\b|\b(?:medical technologist|chemist|microbiologist|biologist|phlebotomist)\b/i,
  ],
  [
    'electrical',
    /\b(?:hardware|electrical|electronics?|pcb|rf|battery|semiconductor|high[- ]voltage) (?:\w+ )?(?:test\w*|validation|qa|quality)\b/i,
  ],
  [
    'mechanical',
    /\b(?:mechanical|engine|vehicle|crash|hydraulic|propulsion|structural|aircraft|flight) (?:\w+ )?(?:test\w*|inspect\w*|quality)\b/i,
  ],
  [
    'product-quality',
    /\b(?:manufacturing|production|food|supplier|incoming|product|pharma\w*|gmp|construction|textile|garment) (?:quality|qa|qc)\b|\bquality (?:control|inspector)\b|\bqc (?:inspector|technician|engineer|analyst)\b/i,
  ],
  [
    'software-testing',
    /\b(?:sdet|qe|in test)\b|\b(?:qa|test(?:ing)?|quality(?: assurance)?) automation\b|\bautomation (?:qa|test\w*)\b|\b(?:software|manual|performance|penetration|mobile|web|app|api|game|localization|usability|functional|selenium|playwright|cypress|uat) (?:\w+ )?(?:qa|test\w*|quality)\b/i,
  ],
  [
    'industrial-automation',
    /\b(?<!quality )(?:industrial|factory|plant|building|manufacturing|plc|scada|controls?)[\s/-]+(?:automation|engineer|programmer|technician)\b|\bplc\b|\bscada\b|\bmechatronic/i,
  ],
  [
    'ai-automation',
    /\b(?:ai|a\.i\.|artificial intelligence|gen ?ai|llm|agentic|workflow|no-code|low-code|n8n|zapier)\b[\s/&-]*(?:workflow |agent |process )*automation\b|\bautomation\b.*\b(?:ai|llm|n8n|zapier|workflows?)\b/i,
  ],
  [
    'devops',
    /\b(?:devops|site reliability|sre|cloud engineer|platform engineer|infrastructure|systems? administrator)\b/i,
  ],
  ['security', /\b(?:security|soc analyst)\b/i],
  [
    'data',
    /\b(?:data (?:engineer|scientist|analyst|architect)|machine learning|ml engineer|ai engineer|bi (?:developer|analyst)|business intelligence)\b/i,
  ],
  ['electrical', /\b(?:electrical|electronics?) (?:\w+ )?(?:engineer|technician|designer)|\belectrician\b/i],
  [
    'mechanical',
    /\b(?:mechanical|chemical|process|hvac|maintenance) (?:\w+ )?(?:engineer|technician|designer)|\bwelder\b|\bmechanic\b|\bmachinist\b/i,
  ],
  ['construction', /\b(?:civil engineer|site engineer|construction|carpenter|plumber|snickare)\b/i],
  ['nursing', /\b(?:nurses?|nursing|caregiver|care assistant|sjuksköterska|pflegefach\w*)\b/i],
  ['medicine', /\b(?:physicians?|doctors?|psychiatrist|psychologist|therapist|dentist|pharmacist)\b/i],
  ['product-project', /\b(?:product (?:manager|owner)|project manager|program manager|scrum master|agile coach)\b/i],
  ['design', /\b(?:designer|ux|art director)\b/i],
  [
    'software-development',
    /\b(?:software|front-?end|back-?end|full-?stack|web|mobile|android|ios|java|python|php|\.net|javascript|react|node)\b.*\b(?:engineer|developer|architect|programmer)\b|\bdeveloper\b|\bprogrammer\b/i,
  ],
  ['marketing', /\b(?:marketing|seo|content (?:manager|strategist)|social media|brand manager|copywriter|growth)\b/i],
  ['sales', /\b(?:sales|account (?:executive|manager)|business development)\b/i],
  [
    'support',
    /\b(?:customer (?:service|support|success)|help ?desk|call cent(?:er|re)|technical support|it support)\b/i,
  ],
  ['finance', /\b(?:accountant|accounting|auditor|bookkeeper|controller|payroll|financial|tax)\b/i],
  ['hr', /\b(?:hr|human resources|recruiter|recruitment|talent acquisition|people operations)\b/i],
  ['teaching', /\b(?:teacher|lecturer|tutor|professor|educator|instructor)\b/i],
  ['logistics', /\b(?:logistics|warehouse|driver|supply chain|forklift|dispatcher)\b/i],
  ['hospitality', /\b(?:chef|cook|waiter|waitress|barista|bartender|hotel|restaurant|housekeep\w*)\b/i],
  ['legal', /\b(?:lawyer|legal|paralegal|attorney)\b/i],
  ['administration', /\b(?:administrative|office manager|receptionist|secretary|personal assistant|data entry)\b/i],
];

/**
 * Titles that more than one profession uses, with the usual one. The text has to speak clearly for another. For a bare
 * "Automation Engineer" there is no usual one.
 */
const AMBIGUOUS: ReadonlyArray<readonly [RegExp, RoleFamily | undefined]> = [
  [/\b(?:quality|qa|qc) (?:technician|inspector|operator)\b/i, 'product-quality'],
  [/\b(?:qa|quality assurance|testers?|test(?:ing)?)\b(?! (?:driver|pilot|kitchen))/i, 'software-testing'],
  [/\bquality (?:\w+ )?(?:engineer|manager|specialist|analyst|lead)\b/i, 'product-quality'],
  [/\bautomation\b/i, undefined],
  [/\b(?:inspector|technician|laboratory|validation engineer|verification engineer)\b/i, undefined],
];

/** The vocabulary of professions that share titles. Different words count, not how often they come. */
const VOCABULARY: ReadonlyArray<readonly [RoleFamily, RegExp]> = [
  [
    'software-testing',
    /\b(?:selenium|playwright|cypress|appium|webdriver\w*|postman|rest assured|test (?:cases?|plans?|automation|suites?|scripts?|strategy)|regression|automated tests?|api tests?|api testing|bug reports?|testng|junit|pytest|cucumber|software (?:quality|testing|testers?)|user stories|web applications?|sdlc|istqb)\b/gi,
  ],
  [
    'industrial-automation',
    /\b(?:plc|scada|hmi|siemens|tia portal|allen[- ]bradley|rockwell|robot(?:ic)? cells?|sensors?|actuators?|commissioning|production lines?|control panels?|field ?bus|profinet)\b/gi,
  ],
  [
    'process-automation',
    /\b(?:rpa|uipath|blue prism|automation anywhere|power automate|process mining|software robots?)\b/gi,
  ],
  [
    'ai-automation',
    /\b(?:n8n|zapier|make\.com|llms?|gpt|chatgpt|openai|prompts?|ai agents?|ai workflows?|airtable|webhooks?|langchain|generative ai|business processes)\b/gi,
  ],
  [
    'material-testing',
    /\b(?:non-?\s?destructive|ndt|nde|ultrasonic|radiograph\w*|x-?ray|eddy current|magnetic particle|(?:dye|liquid) penetrant|penetrant|weld(?:s|ing)?|metallurg\w*|tensile|hardness test\w*|asnt|en iso 9712|nas ?410|material testing|composites?|spacecraft|castings?|forgings?)\b/gi,
  ],
  [
    'product-quality',
    /\b(?:six sigma|spc|cmm|calipers?|micrometers?|blueprints?|iso 9001|iso 13485|as9100|iatf 16949|gmp|haccp|ppap|fmea|capa|gauges?|production line|incoming inspection|final inspection|shop floor|non-?conform\w*|first article|machined parts|suppliers?|lean manufacturing|gd&t)\b/gi,
  ],
  [
    'electrical',
    /\b(?:oscilloscopes?|multimeters?|pcbs?|circuits?|solder(?:ing)?|schematics?|voltages?|wiring|harness(?:es)?|high[- ]voltage|emc|spectrum analy[sz]ers?|power electronics|labview|test benches|circuit boards?)\b/gi,
  ],
  [
    'mechanical',
    /\b(?:hydraulics?|pneumatics?|cad|solidworks|cnc|machining|torque|engines?|turbines?|gearbox(?:es)?|vibration|fatigue tests?|dynamometers?|assembly drawings?|tolerances)\b/gi,
  ],
  [
    'laboratory',
    /\b(?:pipett\w*|specimens?|reagents?|assays?|hplc|chromatography|microscop\w*|blood samples?|glp|clia|wet lab|titration|cell culture|samples?|laboratory|spectroscopy|pathology)\b/gi,
  ],
  [
    'nursing',
    /\b(?:patients?|vital signs|bedside|wards?|registered nurse|care plans?|medication administration|bls|acls)\b/gi,
  ],
  [
    'software-development',
    /\b(?:pull requests?|codebase|code reviews?|microservices?|back-?end|front-?end|software development|rest apis?|frameworks?|typescript|react|spring boot|deployments?|kubernetes|git)\b/gi,
  ],
  [
    'finance',
    /\b(?:ledgers?|reconciliations?|accounts payable|accounts receivable|ifrs|gaap|month-end|balance sheets?|audits?|tax returns?)\b/gi,
  ],
];

const AUTOMATION: ReadonlySet<RoleFamily> = new Set([
  'software-testing',
  'industrial-automation',
  'process-automation',
  'ai-automation',
]);

/** Different words of each profession in the text, the most first. */
function wordsOf(text: string): { family: RoleFamily; count: number }[] {
  const lower = text.toLowerCase();
  return VOCABULARY.map(([family, words]) => ({ family, count: new Set(lower.match(words)).size })).sort(
    (a, b) => b.count - a.count,
  );
}

/** Words an unknown title needs in its text before the text may name the profession. */
const CLEAR = 4;

export function roleFamily(title: string, text = ''): RoleFamily | undefined {
  const named = BY_TITLE.find(([, regex]) => regex.test(title))?.[0];
  if (named) return named;
  const ambiguous = AMBIGUOUS.find(([regex]) => regex.test(title));
  const all = wordsOf(text);
  if (/\bautomation\b/i.test(title) && !ambiguous?.[1]) {
    const [best, second] = all.filter(({ family }) => AUTOMATION.has(family));
    return best && best.count > (second?.count ?? 0) ? best.family : undefined;
  }
  const [best, second] = all;
  if (!best) return ambiguous?.[1];
  const usual = ambiguous?.[1];
  if (usual) {
    const own = all.find(({ family }) => family === usual)?.count ?? 0;
    // Developers' words in a test job do not make it a development job.
    const other = all.find(({ family }) => family !== usual && family !== 'software-development');
    return other && other.count >= 2 && other.count > own * 1.5 ? other.family : usual;
  }
  const enough = ambiguous ? CLEAR / 2 : CLEAR;
  return best.count >= enough && best.count >= 2 * (second?.count ?? 0) ? best.family : undefined;
}

/** Pairs between which people really move. */
const RELATED: ReadonlyArray<readonly [RoleFamily, RoleFamily]> = [
  ['software-testing', 'software-development'],
  ['software-testing', 'devops'],
  ['software-development', 'devops'],
  ['software-development', 'data'],
  ['software-development', 'design'],
  ['devops', 'security'],
  ['software-development', 'security'],
  ['software-testing', 'product-project'],
  ['software-development', 'product-project'],
  ['design', 'product-project'],
  ['marketing', 'sales'],
  ['marketing', 'design'],
  ['marketing', 'product-project'],
  ['sales', 'support'],
  ['ai-automation', 'software-development'],
  ['ai-automation', 'data'],
  ['ai-automation', 'process-automation'],
  ['process-automation', 'software-development'],
  ['industrial-automation', 'electrical'],
  ['industrial-automation', 'mechanical'],
  ['industrial-automation', 'product-quality'],
  ['product-quality', 'mechanical'],
  ['product-quality', 'electrical'],
  ['product-quality', 'material-testing'],
  ['product-quality', 'laboratory'],
  ['material-testing', 'mechanical'],
  ['material-testing', 'laboratory'],
  ['mechanical', 'electrical'],
  ['mechanical', 'construction'],
  ['electrical', 'construction'],
  ['laboratory', 'medicine'],
  ['laboratory', 'nursing'],
  ['nursing', 'medicine'],
  ['nursing', 'teaching'],
  ['finance', 'administration'],
  ['hr', 'administration'],
  ['support', 'administration'],
  ['logistics', 'administration'],
  ['legal', 'administration'],
  ['security', 'software-testing'],
];

export type FamilyRelation = 'same' | 'related' | 'unrelated' | 'unknown';

export function relation(a: RoleFamily | undefined, b: RoleFamily | undefined): FamilyRelation {
  if (!a || !b) return 'unknown';
  if (a === b) return 'same';
  return RELATED.some(([x, y]) => (x === a && y === b) || (x === b && y === a)) ? 'related' : 'unrelated';
}

export const familyLabel = (family: RoleFamily): string =>
  family === 'material-testing'
    ? 'non-destructive and material testing'
    : family === 'product-quality'
      ? 'manufacturing quality'
      : family.replace('ai-', 'AI ').replace(/-/g, ' ').replace(/^hr$/, 'HR');
