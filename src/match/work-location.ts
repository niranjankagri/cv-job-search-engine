/**
 * From where a job can be done, seen from where the person lives. "Remote" alone says too little: a remote job for
 * people in Germany is closed to someone in India until they have moved there.
 */
import type { Profile } from '../model/types';
import type { JobFeatures } from './job-features';
import { describePlace, placeIncludes } from './place';

export type WorkScope =
  | 'worldwide'
  /** Remote, and open to the person's country. */
  | 'home'
  /** Remote within one or more countries, or a region, that do not include the person's. */
  | 'country'
  | 'region'
  /** The same, but the person wants to move there. */
  | 'after-move'
  /** Remote, without a word about who may apply. */
  | 'unstated'
  | 'hybrid'
  | 'onsite';

/** Countries the person wants to move to and the place includes. */
export const targetsIn = ({ place }: JobFeatures, { preference }: Profile): string[] =>
  preference.relocate ? (preference.targetCountries ?? []).filter((code) => placeIncludes(place, code)) : [];

export function workScope(features: JobFeatures, profile: Profile): WorkScope {
  const { arrangement, place } = features;
  if (arrangement.kind !== 'remote') return arrangement.kind;
  if (place.anywhere) return 'worldwide';
  if (place.unknown) return 'unstated';
  if (profile.countryCode && placeIncludes(place, profile.countryCode)) return 'home';
  if (targetsIn(features, profile).length > 0) return 'after-move';
  return place.countries.size > 0 ? 'country' : 'region';
}

export function describeScope(scope: WorkScope, { place }: JobFeatures): string {
  switch (scope) {
    case 'worldwide':
      return 'Remote worldwide';
    case 'home':
      return 'Remote from your country';
    case 'country':
    case 'region':
      return `Remote within ${describePlace(place)}`;
    case 'after-move':
      return `Remote after moving to ${describePlace(place)}`;
    case 'unstated':
      return 'Remote, countries not stated';
    case 'hybrid':
      return 'Hybrid';
    case 'onsite':
      return 'On-site';
  }
}
