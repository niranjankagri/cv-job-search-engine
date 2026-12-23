/**
 * Families of roles, to tell jobs apart that only share a word. "Automation Engineer" can mean test automation, a
 * factory's control systems, office robots (RPA) or AI workflows: four professions with little in common. The title
 * decides when it can; a bare "Automation Engineer" is decided by what the text around it talks about.
 */
export type RoleFamily =
  | 'software-testing'
  | 'industrial-automation'
  | 'process-automation'
  | 'ai-automation'
  | 'product-quality'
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
  | 'mechanical-electrical'
  | 'construction'
  | 'logistics'
  | 'hospitality'
  | 'legal'
  | 'administration';

/** First match wins, so the specific families stand before the general ones. */
const BY_TITLE: ReadonlyArray<[RoleFamily, RegExp]> = [
  ['process-automation', /\b(?:rpa|robotic process|uipath|blue prism|automation anywhere|power automate)\b/i],
  [
    'software-testing',
    /\b(?:qa|sdet|quality assurance|testers?|test(?:ing)? (?:automation|engineer|analyst|lead|manager|architect|specialist|consultant)|(?:software|automation|performance|penetration)? ?test(?:ing)?\b(?! (?:driver|pilot|kitchen))|in test|qe)\b/i,
  ],
  [
    'industrial-automation',
    /\b(?<!quality )(?:industrial|factory|plant|building|manufacturing|plc|scada|controls?)[\s/-]+(?:automation|engineer|programmer|technician)\b|\bplc\b|\bscada\b|\bmechatronic/i,
  ],
  [
    'ai-automation',
    /\b(?:ai|a\.i\.|artificial intelligence|gen ?ai|llm|agentic|workflow|no-code|low-code|n8n|zapier)\b[\s/&-]*(?:workflow |agent |process )*automation\b|\bautomation\b.*\b(?:ai|llm|n8n|zapier|workflows?)\b/i,
  ],
  ['product-quality', /\bquality (?:engineer|inspector|control|manager|technician)\b/i],
  [
    'devops',
    /\b(?:devops|site reliability|sre|cloud engineer|platform engineer|infrastructure|systems? administrator)\b/i,
  ],
  ['security', /\b(?:security|soc analyst)\b/i],
  [
    'data',
    /\b(?:data (?:engineer|scientist|analyst|architect)|machine learning|ml engineer|ai engineer|bi (?:developer|analyst)|business intelligence)\b/i,
  ],
  [
    'mechanical-electrical',
    /\b(?:mechanical|electrical|chemical|process|electronics|hvac) (?:engineer|technician)|\belectrician\b|\bwelder\b|\bmechanic\b/i,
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

/** What a bare "Automation Engineer" turns out to be, by the vocabulary of its description. */
const BY_TEXT: ReadonlyArray<[RoleFamily, RegExp]> = [
  [
    'software-testing',
    /\b(?:selenium|playwright|cypress|appium|test (?:cases?|plans?|automation|suites?|strategy)|regression|quality assurance|qa|automated tests?|bug reports?|testng|junit|cucumber)\b/gi,
  ],
  [
    'industrial-automation',
    /\b(?:plc|scada|hmi|siemens|tia portal|allen[- ]bradley|rockwell|robot(?:ic)? cells?|sensors?|actuators?|commissioning|control panels?|field ?bus|profinet)\b/gi,
  ],
  [
    'process-automation',
    /\b(?:rpa|uipath|blue prism|automation anywhere|power automate|process mining|software robots?)\b/gi,
  ],
  [
    'ai-automation',
    /\b(?:n8n|zapier|make\.com|llms?|gpt|chatgpt|openai|prompts?|ai agents?|ai workflows?|airtable|webhooks?|langchain|generative ai|business processes)\b/gi,
  ],
];

export function roleFamily(title: string, text = ''): RoleFamily | undefined {
  const named = BY_TITLE.find(([, regex]) => regex.test(title))?.[0];
  if (named || !/\bautomation\b/i.test(title)) return named;
  const [best, second] = BY_TEXT.map(([family, words]) => ({
    family,
    count: new Set(text.toLowerCase().match(words)).size,
  })).sort((a, b) => b.count - a.count);
  return best && best.count > 0 && best.count > (second?.count ?? 0) ? best.family : undefined;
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
  ['industrial-automation', 'mechanical-electrical'],
  ['industrial-automation', 'product-quality'],
  ['product-quality', 'mechanical-electrical'],
  ['mechanical-electrical', 'construction'],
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
  family.replace('ai-', 'AI ').replace(/-/g, ' ').replace(/^hr$/, 'HR');
