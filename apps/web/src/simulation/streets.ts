// The streets round a place, read from the base map: what the members of a show keep to, so that
// nobody crosses a block of houses (@tesel/scenario's WalkNetwork). Read from the base map's last
// level, where every footpath is, through the same tiles the map shows, downloaded ones first: a
// presentation given offline, on a downloaded area, has its streets too.

import { VectorTile } from '@mapbox/vector-tile';
import { offsetMeters } from '@tesel/core';
import type { LatLon } from '@tesel/protocol';
import { WalkNetwork } from '@tesel/scenario';
import { PbfReader } from 'pbf';

import { boundsAround, tilesInBounds, type TileCoord } from '../lib/map/tiles/math.ts';
import { BASEMAP_MAX_ZOOM } from '../lib/map/tiles/sources.ts';

/** The base map's tile at a place, or undefined where it cannot be had (offline, not downloaded). */
export type BasemapTile = (tile: TileCoord) => Promise<ArrayBuffer | undefined>;

/**
 * Kinds of the base map's roads (the Protomaps schema) a town's team moves along, on foot or by
 * car: streets, roads and paths, not motorways or railways.
 */
const STREETS = new Set(['major_road', 'minor_road', 'path', 'other']);

/**
 * The streets within `radius` metres of `centre`, joined into a network; null where the map has
 * none, or cannot be read. A tile that cannot be had is left out, and the others kept.
 */
export async function streetsAround(
  centre: LatLon,
  radius: number,
  tileOf: BasemapTile,
): Promise<WalkNetwork | null> {
  const bounds = boundsAround([
    offsetMeters(centre, -radius, -radius),
    offsetMeters(centre, radius, radius),
  ]);
  const tiles = [...tilesInBounds(bounds, BASEMAP_MAX_ZOOM, BASEMAP_MAX_ZOOM)];
  const lines = await Promise.all(
    tiles.map(async (tile) => {
      try {
        const bytes = await tileOf(tile);
        return bytes === undefined ? [] : streetsIn(bytes, tile);
      } catch (error) {
        console.warn('A base map tile could not be read:', error);
        return [];
      }
    }),
  );
  return WalkNetwork.from(lines.flat());
}

/** The streets one tile of the base map holds, each as the points of a line. */
function streetsIn(bytes: ArrayBuffer, { z, x, y }: TileCoord): LatLon[][] {
  const roads = new VectorTile(new PbfReader(new Uint8Array(bytes))).layers['roads'];
  if (roads === undefined) return [];
  const lines: LatLon[][] = [];
  for (let index = 0; index < roads.length; index += 1) {
    const feature = roads.feature(index);
    if (!STREETS.has(String(feature.properties['kind']))) continue;
    const { geometry } = feature.toGeoJSON(x, y, z);
    const parts =
      geometry.type === 'LineString'
        ? [geometry.coordinates]
        : geometry.type === 'MultiLineString'
          ? geometry.coordinates
          : [];
    for (const part of parts) lines.push(part.map(([lon = 0, lat = 0]) => ({ lat, lon })));
  }
  return lines;
}
