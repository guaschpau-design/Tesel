// What the camera view shows (ADR-0171): always the group's members, an SOS above all, and the
// way this device is being guided; of the places around, only the few nearest that matter, so
// that the picture never fills with labels.

import { distanceMeters, offsetMeters, openSosCalls, type GroupState } from '@tesel/core';
import type { LatLon, NodeId } from '@tesel/protocol';

import { aliasOf } from '../members/alias.ts';
import { STALE_AFTER_S } from '../members/member-features.ts';
import type { Leg } from '../navigation/leg.ts';
import type { GlyphName } from '../ui/glyphs.ts';
import type { Tone } from '../ui/theme.ts';

/** No more places than this at once. */
export const MOST_PLACES = 5;
/** Places of one kind closer than this to one already shown are one site: a hospital's towers. */
const ONE_SITE_M = 300;

export type LookItem =
  | {
      readonly kind: 'member';
      readonly key: string;
      readonly id: NodeId;
      readonly label: string;
      readonly at: LatLon;
      /** When they last told where they were, in seconds since the epoch. */
      readonly time: number;
      readonly sos: boolean;
      readonly stale: boolean;
    }
  | { readonly kind: 'guide'; readonly key: string; readonly at: LatLon }
  | ({ readonly key: string; readonly label: string; readonly at: LatLon } & PlaceLook);

/** How a place is drawn: a service with its pictogram, or a peak with its height. */
type PlaceLook =
  | { readonly kind: 'service'; readonly glyph: GlyphName; readonly tone: Tone }
  | { readonly kind: 'peak'; readonly height: number };

/** A place the map knows of, as places.ts reads it. */
export type Place = {
  readonly key: string;
  readonly label: string;
  readonly at: LatLon;
} & PlaceLook & {
    /** How much it matters: the farther it may be and still be shown, in metres. */
    readonly reach: number;
  };

/** The members who told where they are, but this device, each with whether they call for help. */
export function memberItems(
  state: Pick<
    GroupState,
    'positions' | 'members' | 'memberStates' | 'teams' | 'sos' | 'sosCancels'
  >,
  self: NodeId,
  now: number,
): LookItem[] {
  const calling = new Set([...openSosCalls(state)].map(([, call]) => call.origin));
  const items: LookItem[] = [];
  for (const [origin, report] of state.positions) {
    if (report.type !== 'position' || origin === self) continue;
    items.push({
      kind: 'member',
      key: `member:${origin}`,
      id: origin,
      label: aliasOf(state, origin),
      at: { lat: report.lat, lon: report.lon },
      time: report.time,
      sos: calling.has(origin),
      stale: now - report.time > STALE_AFTER_S,
    });
  }
  return items;
}

/** Where guidance leads next, as a point the camera can show, or none if it leads nowhere now. */
export function guideItem(from: LatLon, leg: Leg | null): LookItem[] {
  if (leg === null || leg.arrived) return [];
  const radians = (leg.bearing * Math.PI) / 180;
  const at = offsetMeters(from, leg.metres * Math.cos(radians), leg.metres * Math.sin(radians));
  return [{ kind: 'guide', key: 'guide', at }];
}

/**
 * The places worth showing from `from`: within their reach, the nearest first, MOST_PLACES at
 * most, and one of each site.
 */
export function nearestPlaces(places: readonly Place[], from: LatLon): LookItem[] {
  return places
    .map((place) => ({ place, metres: distanceMeters(from, place.at) }))
    .filter(({ place, metres }) => metres <= place.reach)
    .sort((a, b) => a.metres / a.place.reach - b.metres / b.place.reach)
    .reduce<Place[]>((shown, { place }) => {
      const same = shown.some(
        (other) => sameKind(other, place) && distanceMeters(other.at, place.at) < ONE_SITE_M,
      );
      return same || shown.length === MOST_PLACES ? shown : [...shown, place];
    }, []);
}

function sameKind(a: Place, b: Place): boolean {
  if (a.kind === 'peak' || b.kind === 'peak') return a.kind === b.kind;
  return a.glyph === b.glyph;
}

/** Up to two letters for a member's circle: the first of their first two words. */
export function initialsOf(label: string): string {
  const words = label
    .trim()
    .split(/\s+/u)
    .filter((word) => word.length > 0);
  const letters = words
    .slice(0, 2)
    .map((word) => word.codePointAt(0) ?? 0)
    .map((code) => String.fromCodePoint(code));
  return letters.join('').toUpperCase() || '?';
}
