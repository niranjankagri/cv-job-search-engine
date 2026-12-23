/**
 * Place (10 of 100) and whether the person can take the job at all.
 *
 * Remote jobs: who the posting accepts ("Worldwide", "Europe", "USA only") against where the person lives.
 * A remote job closed to the person's country is "blocked": shown only when the user asks for it, with the reason.
 * On-site and hybrid jobs: same city 10, same country 8, another country 4 when the person would relocate,
 * otherwise blocked. Preferences: "remote only" blocks on-site jobs, "on-site only" gives remote jobs 3 points.
 */
import { countryByCode } from '../../knowledge/places';
import type { Reason, RuleResult } from '../../model/types';
import { describePlace, placeIncludes } from '../place';
import type { RuleContext, ScoringRule } from './rule';

export class LocationRule implements ScoringRule {
  readonly name = 'place';
  readonly max = 10;

  evaluate({ job, features, index }: RuleContext): RuleResult {
    const { countryCode, city, preference } = index.profile;
    const place = features.place;
    const result = (points: number, reason: Reason, blocked = false): RuleResult => ({
      rule: this.name,
      points,
      max: this.max,
      reasons: [reason],
      ...(blocked ? { blocked } : {}),
    });
    const home = countryCode ? (countryByCode(countryCode)?.name ?? countryCode) : undefined;

    if (job.remote) {
      if (!preference.remote) return result(3, { kind: 'info', text: 'Remote job, you asked for on-site work' });
      if (place.anywhere) return result(10, { kind: 'plus', text: 'Remote, open worldwide' });
      if (place.unknown || !countryCode) {
        return result(7, { kind: 'info', text: `Remote (${job.location || 'no location limits stated'})` });
      }
      if (placeIncludes(place, countryCode)) {
        return result(10, { kind: 'plus', text: `Remote, open to ${home} (${describePlace(place)})` });
      }
      return result(0, { kind: 'warning', text: `Remote only for ${describePlace(place)}, you live in ${home}` }, true);
    }

    if (!preference.onsite) {
      return result(
        0,
        { kind: 'warning', text: `On-site in ${job.location || 'an unknown place'}, you asked for remote only` },
        true,
      );
    }
    const jobCountries = place.countries.size > 0 ? place.countries : new Set(job.countryHint ? [job.countryHint] : []);
    if (!countryCode || jobCountries.size === 0) {
      return result(5, { kind: 'info', text: `On-site in ${job.location || 'a place the posting does not name'}` });
    }
    if (city && place.city && place.city.toLowerCase() === city.toLowerCase()) {
      return result(10, { kind: 'plus', text: `On-site in your city, ${place.city}` });
    }
    if (jobCountries.has(countryCode)) {
      return result(8, { kind: 'plus', text: `On-site in ${job.location || home}, in your country` });
    }
    if (preference.relocate) {
      return result(4, { kind: 'info', text: `On-site in ${job.location}: you would relocate` });
    }
    return result(0, { kind: 'warning', text: `On-site in ${job.location}, not in ${home}` }, true);
  }
}
