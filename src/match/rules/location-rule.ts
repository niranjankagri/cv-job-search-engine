/**
 * Place (10 of 100) and whether the place rules the job out.
 *
 * Remote jobs: who the posting accepts ("Worldwide", "Europe", "USA only") against where the person lives. One that is
 * closed to the person's country is blocked, unless it is limited to a country the person wants to move to.
 * On-site and hybrid jobs at home: same city 10, same country 8, when the person wants them (`onsite`, `hybrid`).
 * On-site and hybrid jobs abroad depend on `relocate` alone, not on the wish for an office at home: a target city 10,
 * a target country 9, any country when no target is chosen 4, otherwise blocked.
 * "Hybrid" is never treated as remote (match/arrangement.ts).
 */
import { countryByCode } from '../../knowledge/places';
import type { Reason, RuleResult } from '../../model/types';
import { ARRANGEMENT_LABEL } from '../arrangement';
import { countriesOf } from '../eligibility';
import { describePlace, placeIncludes } from '../place';
import { targetsIn } from '../work-location';
import type { RuleContext, ScoringRule } from './rule';

export class LocationRule implements ScoringRule {
  readonly name = 'place';
  readonly max = 10;

  evaluate(context: RuleContext): RuleResult {
    return context.features.arrangement.kind === 'remote' ? this.remote(context) : this.atPlace(context);
  }

  private result(points: number, kind: Reason['kind'], text: string, blocked = false): RuleResult {
    return { rule: this.name, points, max: this.max, reasons: [{ kind, text }], ...(blocked ? { blocked } : {}) };
  }

  private remote({ job, features, index }: RuleContext): RuleResult {
    const { place } = features;
    const { countryCode, preference } = index.profile;
    const home = countryCode ? (countryByCode(countryCode)?.name ?? countryCode) : undefined;
    if (!preference.remote) return this.result(3, 'info', 'Remote job, you asked for on-site work');
    if (place.anywhere) {
      if (preference.remoteWorldwide === false)
        return this.result(3, 'info', 'Remote worldwide, which you did not ask for');
      return this.result(10, 'plus', 'Remote, open worldwide');
    }
    if (place.unknown || !countryCode) {
      return this.result(7, 'info', `Remote (${job.location || 'no location limits stated'})`);
    }
    if (placeIncludes(place, countryCode)) {
      if (preference.remoteFromHome === false)
        return this.result(3, 'info', `Remote from ${home}, which you did not ask for`);
      return this.result(10, 'plus', `Remote, open to ${home} (${describePlace(place)})`);
    }
    if (targetsIn(features, index.profile).length > 0) {
      return this.result(5, 'info', `Remote within ${describePlace(place)}: you would have to live there first`);
    }
    return this.result(0, 'warning', `Remote only for ${describePlace(place)}, you live in ${home}`, true);
  }

  private atPlace({ job, features, index }: RuleContext): RuleResult {
    const { countryCode, city, preference } = index.profile;
    const { place, arrangement } = features;
    const label = ARRANGEMENT_LABEL[arrangement.kind];
    const wanted = arrangement.kind === 'hybrid' ? (preference.hybrid ?? preference.onsite) : preference.onsite;
    const refused = () => {
      const asked =
        !preference.onsite && !preference.hybrid ? 'you asked for remote only' : 'which you did not ask for';
      return this.result(0, 'warning', `${label} in ${job.location || 'an unknown place'}, ${asked}`, true);
    };
    const countries = countriesOf(job, features);
    if (!countryCode || countries.size === 0) {
      if (!wanted && !preference.relocate) return refused();
      return this.result(5, 'info', `${label} in ${job.location || 'a place the posting does not name'}`);
    }
    const home = countryByCode(countryCode)?.name ?? countryCode;
    if (countries.has(countryCode)) {
      if (!wanted) return refused();
      if (city && place.city?.toLowerCase() === city.toLowerCase()) {
        return this.result(10, 'plus', `${label} in your city, ${place.city}`);
      }
      return this.result(8, 'plus', `${label} in ${job.location || home}, in your country`);
    }
    if (!preference.relocate) {
      return wanted ? this.result(0, 'warning', `${label} in ${job.location}, not in ${home}`, true) : refused();
    }
    const cities = (preference.targetCities ?? []).map((name) => name.toLowerCase());
    if (place.city && cities.includes(place.city.toLowerCase())) {
      return this.result(10, 'plus', `${label} in ${place.city}, where you want to go`);
    }
    const targets = preference.targetCountries ?? [];
    if (targets.length === 0) return this.result(4, 'info', `${label} in ${job.location}: you would relocate`);
    if (targets.some((code) => countries.has(code))) {
      // Without a word about the visa they need, the place is a hope rather than a match.
      const settled =
        !preference.needsVisa ||
        features.visa.status === 'available' ||
        preference.authorizedCountries?.some((code) => countries.has(code));
      return this.result(settled ? 9 : 6, 'plus', `${label} in ${job.location}, a country you want to move to`);
    }
    return this.result(0, 'warning', `${label} in ${job.location}, not one of your target countries`, true);
  }
}
