// What the camera view works out every few seconds, rather than with every turn of the phone
// (ADR-0171): the places worth showing, the heights of this device and of what it shows, from the
// elevation, and what the ground or a building hides.

import { distanceMeters, eastNorthMeters } from '@tesel/core';
import type { LatLon } from '@tesel/protocol';
import type { GeoJSONFeature, Map as MapLibreMap } from 'maplibre-gl';

import type { Locale } from '../i18n/index.ts';
import { BUILDING_LAYER, BUILDINGS_SOURCE } from '../map/style/buildings.ts';
import type { Heights } from '../terrain/elevation.ts';
import { nearestPlaces, type LookItem } from './look-items.ts';
import { placesOnMap } from './places.ts';
import {
  BUILDINGS_REACH_M,
  buildingHides,
  EYE_ABOVE_GROUND_M,
  footprintOf,
  groundHidesSpot,
  type Footprint,
} from './sight.ts';

/** A service's sign, above its door. */
const SIGN_ABOVE_GROUND_M = 4;

export class LookView {
  /** This device's camera, metres above sea level; null until the elevation is read. */
  eye: number | null = $state(null);
  places: readonly LookItem[] = $state.raw([]);
  /** Each item's height above sea level, by key; missing or null where unknown. */
  heights: Readonly<Record<string, number | null>> = $state.raw({});
  /** The keys of the items the ground or a building hides. */
  hidden: Readonly<Record<string, true>> = $state.raw({});

  readonly #map: MapLibreMap;
  readonly #locale: Locale;

  constructor(map: MapLibreMap, locale: Locale) {
    this.#map = map;
    this.#locale = locale;
  }

  /** Works it all out again for this device at `from`, with what else it shows. */
  async refresh(
    from: LatLon,
    shown: readonly LookItem[],
    elevation: Heights | null,
  ): Promise<void> {
    this.places = nearestPlaces(placesOnMap(this.#map, this.#locale), from);
    const items = [...shown, ...this.places];
    if (elevation === null) return;
    const [ground = null, ...grounds] = await elevation.elevations([
      from,
      ...items.map((item) => item.at),
    ]);
    if (ground === null) return;
    const eye = ground + EYE_ABOVE_GROUND_M;
    const heights: Record<string, number | null> = {};
    items.forEach((item, index) => {
      heights[item.key] = heightOf(item, grounds[index] ?? null);
    });
    const buildings = this.#footprints(from);
    const hidden: Record<string, true> = {};
    await Promise.all(
      items.map(async (item) => {
        const height = heights[item.key] ?? null;
        if (height === null) return;
        const metres = distanceMeters(from, item.at);
        const offset = eastNorthMeters(from, item.at);
        const byBuilding =
          metres < BUILDINGS_REACH_M && buildingHides(offset, height - eye, buildings);
        const spots = [
          { at: from, height: eye },
          { at: item.at, height },
        ] as const;
        if (byBuilding || (await groundHidesSpot(elevation, spots[0], spots[1], metres))) {
          hidden[item.key] = true;
        }
      }),
    );
    this.eye = eye;
    this.heights = heights;
    this.hidden = hidden;
  }

  /** The buildings the map has loaded near this device, round it. */
  #footprints(from: LatLon): Footprint[] {
    if (this.#map.getSource(BUILDINGS_SOURCE) === undefined) return [];
    return this.#map
      .querySourceFeatures(BUILDINGS_SOURCE, { sourceLayer: BUILDING_LAYER })
      .flatMap((feature) =>
        ringsOf(feature).map((ring) => footprintOf(from, ring, buildingHeight(feature))),
      )
      .filter(({ ring }) =>
        ring.some(({ east, north }) => Math.hypot(east, north) < BUILDINGS_REACH_M),
      );
  }
}

/** How high an item is above sea level, from the ground under it. */
function heightOf(item: LookItem, ground: number | null): number | null {
  if (item.kind === 'peak') return item.height;
  if (ground === null) return null;
  return ground + (item.kind === 'service' ? SIGN_ABOVE_GROUND_M : EYE_ABOVE_GROUND_M);
}

function ringsOf(feature: GeoJSONFeature): (readonly (readonly number[])[])[] {
  const { geometry } = feature;
  if (geometry.type === 'Polygon') return geometry.coordinates.slice(0, 1);
  if (geometry.type === 'MultiPolygon')
    return geometry.coordinates.flatMap((polygon) => polygon.slice(0, 1));
  return [];
}

/** A building's height, as the map draws it raised (map/style/buildings.ts). */
function buildingHeight(feature: GeoJSONFeature): number | null {
  const { height, num_floors: floors } = feature.properties;
  if (typeof height === 'number') return height;
  return typeof floors === 'number' ? floors * 3 : null;
}
