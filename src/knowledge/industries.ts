/** Industries, read from a CV and from postings by the words that belong to them. */
export const INDUSTRIES: ReadonlyArray<[name: string, words: RegExp]> = [
  [
    'Banking and finance',
    /\b(?:bank(?:ing)?|fintech|payments?|financial services|trading|wealth management|lending)\b/gi,
  ],
  ['Insurance', /\b(?:insurance|insurer|insurtech|underwriting)\b/gi],
  [
    'Healthcare',
    /\b(?:healthcare|health care|hospital|clinic(?:al)?|patients?|medical|telehealth|nursing|medtech)\b/gi,
  ],
  ['Pharma and life sciences', /\b(?:pharma\w*|biotech\w*|life sciences?|clinical trials?|gxp)\b/gi],
  ['Retail and e-commerce', /\b(?:e-?commerce|retail\w*|online shop|marketplace|consumer goods)\b/gi],
  ['Travel and hospitality', /\b(?:travel|hotels?|hospitality|airlines?|tourism|restaurants?|booking platform)\b/gi],
  ['Automotive and mobility', /\b(?:automotive|vehicles?|mobility|car maker|e-mobility)\b/gi],
  ['Manufacturing', /\b(?:manufactur\w+|factory|production line|industrial|plant)\b/gi],
  ['Logistics', /\b(?:logistics|supply chain|warehous\w+|freight|shipping|fulfilment|fulfillment)\b/gi],
  ['Telecommunications', /\b(?:telecom\w*|5g|mobile operator|broadband)\b/gi],
  ['Energy', /\b(?:energy|renewables?|solar|wind power|utilities|oil and gas|power grid)\b/gi],
  ['Education', /\b(?:edtech|schools?|universit\w+|e-?learning|teaching|students)\b/gi],
  ['Public sector', /\b(?:public sector|government|municipal\w*|ministry|non-?profit|ngo)\b/gi],
  [
    'Media and entertainment',
    /\b(?:media company|broadcast\w*|publishing|gaming|games studio|streaming service|entertainment)\b/gi,
  ],
  ['Construction and real estate', /\b(?:construction|real estate|property management|proptech|building site)\b/gi],
  ['Software and SaaS', /\b(?:saas|software company|cloud platform|b2b software)\b/gi],
];

/** Industries a text is about, strongest first. One passing mention is not enough. */
export function industriesOf(text: string, atLeast = 2): string[] {
  return INDUSTRIES.map(([name, words]) => ({ name, count: text.match(words)?.length ?? 0 }))
    .filter(({ count }) => count >= atLeast)
    .sort((a, b) => b.count - a.count)
    .slice(0, 3)
    .map(({ name }) => name);
}
