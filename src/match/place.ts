/**
 * Where a posting is, or who a remote posting accepts, read from the board's location text.
 * "Berlin" -> city in DE; "USA, Canada" -> two countries; "Europe" / "EMEA" / "CET +/- 3h" -> regions;
 * "Worldwide" / "Anywhere" -> open to all; "" or something unknown -> unknown.
 */
import { cityMatcher, countryCodeOf, countryMatcher } from '../knowledge';
import { countryByCode, COUNTRY_GROUPS, REGION_WORDS, US_STATE, type Region } from '../knowledge/places';

export interface Place {
  readonly anywhere: boolean;
  readonly countries: ReadonlySet<string>;
  readonly regions: ReadonlySet<Region>;
  readonly city?: string;
  /** Nothing in the text was recognised. */
  readonly unknown: boolean;
}

/**
 * "Quezon City, Remote, PH": a code at the end. Left out: IN and DE (also Indiana and Delaware), and QA, IT and HR,
 * because "Remote - QA" names a department and not Qatar.
 */
const CODE_AT_END = /[,-] ?(?!(?:IN|DE|QA|IT|HR)$)([A-Z]{2})$/;

export function parsePlace(text: string): Place {
  const countries = new Set<string>();
  const regions = new Set<Region>();
  let anywhere = false;
  let city: string | undefined;
  for (const hit of countryMatcher().find(text)) {
    const code = countryCodeOf(hit.name);
    if (code) countries.add(code);
  }
  for (const hit of cityMatcher().find(text)) {
    const [name = '', code = ''] = hit.name.split('|');
    city ??= name;
    countries.add(code);
  }
  for (const [regex, codes] of COUNTRY_GROUPS) if (regex.test(text)) codes.forEach((code) => countries.add(code));
  if (countries.size === 0 && US_STATE.test(text)) countries.add('US');
  const code = countries.size === 0 ? CODE_AT_END.exec(text.trim())?.[1] : undefined;
  if (code && countryByCode(code)) countries.add(code);
  for (const [regex, value] of REGION_WORDS) {
    if (!regex.test(text)) continue;
    if (value === 'anywhere') anywhere = true;
    else value.forEach((region) => regions.add(region));
  }
  const unknown = !anywhere && countries.size === 0 && regions.size === 0;
  return { anywhere, countries, regions, unknown, ...(city ? { city } : {}) };
}

/** Words that may stand next to the place in a title: "US Remote", "Europe only". */
const BESIDE_PLACE = /\b(100%|fully|remote|only|based|hybrid)(?!\p{L})/giu;

/**
 * The place a title names in a part of its own: "Senior QA Engineer - US Remote", "Nurse (New Jersey)". Boards often
 * file such a job under "Anywhere". A place among other words ("Advisor, UK Market") is the work's subject, not a limit.
 */
export function placeOfTitle(title: string): Place | undefined {
  for (const part of title.split(/\s[-–—]\s?|[()[\]|,;:]/)) {
    const text = part.replace(BESIDE_PLACE, ' ').replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const isWhole = (match: RegExpExecArray | null) => match?.[0].length === text.length;
    const named =
      countryMatcher().canonicalName(text) !== undefined ||
      isWhole(US_STATE.exec(text)) ||
      COUNTRY_GROUPS.some(([regex]) => isWhole(regex.exec(text))) ||
      REGION_WORDS.some(([regex, value]) => value !== 'anywhere' && isWhole(regex.exec(text)));
    if (named) return parsePlace(text);
  }
  return undefined;
}

/** Does the place include this country (directly, through its region, or because it is open to all)? */
export function placeIncludes(place: Place, countryCode: string): boolean {
  if (place.anywhere || place.countries.has(countryCode)) return true;
  const region = countryByCode(countryCode)?.region;
  return region !== undefined && place.regions.has(region);
}

/** Readable list for explanations: "United States, Canada" or "Europe". */
export function describePlace(place: Place): string {
  const names = [
    ...[...place.countries].map((code) => countryByCode(code)?.name ?? code),
    ...[...place.regions].map((region) => region.replace('-', ' ').replace(/\b\w/g, (c) => c.toUpperCase())),
  ];
  return names.slice(0, 4).join(', ') + (names.length > 4 ? ' ...' : '');
}
