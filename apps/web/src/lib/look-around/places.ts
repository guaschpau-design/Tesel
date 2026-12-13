// The places the camera view may show (ADR-0171), as the map has them loaded around this device:
// the public services that matter in an emergency, from the base map and the aid points, and the
// peaks with their height, from the landmarks. Each reaches as far as it matters: a hospital or a
// helipad kilometres away, a defibrillator only round the corner, a peak across the valley.

import type { GeoJSONFeature, Map as MapLibreMap } from 'maplibre-gl';

import type { Locale } from '../i18n/index.ts';
import { LANDMARKS_SOURCE } from '../map/style/landmarks.ts';
import { BASEMAP_SOURCE } from '../map/style/style.ts';
import { AID_LAYER, AID_SOURCE } from '../services/aid-points.ts';
import { serviceKindOf, type ServiceKind } from '../services/services.ts';
import type { Place } from './look-items.ts';

/** How far each kind of service is worth showing, in metres; the rest are never shown. */
const SERVICE_REACH: Readonly<Partial<Record<ServiceKind['id'], number>>> = {
  health: 5000,
  fire: 5000,
  police: 3000,
  helipad: 5000,
  landing: 5000,
  defibrillator: 300,
};
const PEAK_REACH = 10_000;

/** The places of the map's loaded tiles around this device. */
export function placesOnMap(map: MapLibreMap, locale: Locale): Place[] {
  const found = [
    ...services(features(map, BASEMAP_SOURCE, 'pois'), locale),
    ...services(features(map, AID_SOURCE, AID_LAYER), locale),
    ...peaks(features(map, LANDMARKS_SOURCE, 'peak')),
  ];
  // A place on the edge of two tiles comes in both.
  return [...new Map(found.map((place) => [place.key, place])).values()];
}

function features(map: MapLibreMap, source: string, sourceLayer: string): GeoJSONFeature[] {
  return map.getSource(source) === undefined
    ? []
    : map.querySourceFeatures(source, { sourceLayer });
}

function services(found: readonly GeoJSONFeature[], locale: Locale): Place[] {
  return found.flatMap((feature) => {
    const kind = serviceKindOf(String(feature.properties['kind'] ?? ''));
    const reach = kind && SERVICE_REACH[kind.id];
    const at = pointOf(feature);
    if (kind === undefined || reach === undefined || at === null) return [];
    const name: unknown = feature.properties[`name:${locale}`] ?? feature.properties['name'];
    return [
      {
        kind: 'service',
        key: `service:${kind.id}:${at.lat.toFixed(5)},${at.lon.toFixed(5)}`,
        label: typeof name === 'string' ? name : '',
        at,
        glyph: kind.glyph,
        tone: kind.tone,
        reach,
      },
    ];
  });
}

function peaks(found: readonly GeoJSONFeature[]): Place[] {
  return found.flatMap((feature) => {
    const { ele, name } = feature.properties;
    const at = pointOf(feature);
    if (typeof ele !== 'number' || at === null) return [];
    return [
      {
        kind: 'peak',
        key: `peak:${at.lat.toFixed(5)},${at.lon.toFixed(5)}`,
        label: typeof name === 'string' ? name : '',
        at,
        height: ele,
        reach: PEAK_REACH,
      },
    ];
  });
}

function pointOf(feature: GeoJSONFeature): { lat: number; lon: number } | null {
  if (feature.geometry.type !== 'Point') return null;
  const [lon, lat] = feature.geometry.coordinates;
  return lon === undefined || lat === undefined ? null : { lat, lon };
}
