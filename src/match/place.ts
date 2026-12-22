/**
 * Where a posting is, or who a remote posting accepts, read from the board's location text.
 * "Berlin" -> city in DE; "USA, Canada" -> two countries; "Europe" / "EMEA" / "CET +/- 3h" -> regions;
 * "Worldwide" / "Anywhere" -> open to all; "" or something unknown -> unknown.
 */
import { cityMatcher, countryCodeOf, countryMatcher } from '../knowledge';
import { countryByCode, REGION_WORDS, type Region } from '../knowledge/places';

export interface Place {
  readonly anywhere: boolean;
  readonly countries: ReadonlySet<string>;
  readonly regions: ReadonlySet<Region>;
  readonly city?: string;
  /** Nothing in the text was recognised. */
  readonly unknown: boolean;
}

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
  for (const [regex, value] of REGION_WORDS) {
    if (!regex.test(text)) continue;
    if (value === 'anywhere') anywhere = true;
    else value.forEach((region) => regions.add(region));
  }
  const unknown = !anywhere && countries.size === 0 && regions.size === 0;
  return { anywhere, countries, regions, unknown, ...(city ? { city } : {}) };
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
