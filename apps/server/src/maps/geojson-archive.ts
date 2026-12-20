// Writes features gathered from a service (build-aid-points.ts, build-landmarks.ts) as a PMTiles
// archive of vector tiles, one layer or several, each at the zooms the app reads it, so the app
// draws them as it draws the base map's own and keeps them in the areas downloaded for offline
// use. The features are cut into tiles by MapLibre's own tiler; only the tiles some feature
// reaches are written. The tiler keeps every tile it cuts, so a country's power lines at street
// zooms would not fit in a build's memory: each zoom is cut a block of the map at a time, with only
// the features that reach the block. An archive too big for memory keeps its features on disk, a
// file per block, until they are cut (feature-spool.ts).

import { gzipSync } from 'node:zlib';

import { GeoJSONVT } from '@maplibre/geojson-vt';
import { fromGeojsonVt } from '@maplibre/vt-pbf';
import type { Feature, FeatureCollection, Geometry, Position } from 'geojson';
import { zxyToTileId } from 'pmtiles';

import { tileOf, type Bounds } from './area.ts';
import { PmtilesWriter } from './pmtiles-writer.ts';

const EXTENT = 4096;
/** Beyond the tile's edge, in its units: lines and fills cut at the edge would show a seam. */
const BUFFER = 64;
/** The zoom of the blocks cut one at a time: some 150 km across, a thousand tiles at zoom 13. */
export const BLOCK_ZOOM = 8;

/** One layer of an archive: its features, and the zooms its tiles hold them at. */
export interface ArchiveLayer {
  /** The layer's name in the tiles, which the app's style reads. */
  readonly name: string;
  readonly features: FeatureCollection;
  /** The properties kept, by name, and their kind, as an archive's metadata describes them. */
  readonly fields: Readonly<Record<string, 'String' | 'Number' | 'Boolean'>>;
  readonly minZoom: number;
  readonly maxZoom: number;
}

/** A layer as an archive's metadata describes it, without its features. */
export type LayerInfo = Omit<ArchiveLayer, 'features'>;

/** What an archive says of itself. */
export interface ArchiveInfo {
  readonly bounds: Bounds;
  /** Name, description and attribution of the archive, and anything else worth recording. */
  readonly metadata: Readonly<Record<string, unknown>>;
}

/** The parts of a geometry to find the tiles it reaches: its lines, its points, its areas. */
function parts(geometry: Geometry): { lines: Position[][]; areas: Position[][] } {
  switch (geometry.type) {
    case 'Point':
      return { lines: [[geometry.coordinates]], areas: [] };
    case 'MultiPoint':
      return { lines: geometry.coordinates.map((point) => [point]), areas: [] };
    case 'LineString':
      return { lines: [geometry.coordinates], areas: [] };
    case 'MultiLineString':
      return { lines: geometry.coordinates, areas: [] };
    case 'Polygon':
      return { lines: [], areas: [geometry.coordinates.flat()] };
    case 'MultiPolygon':
      return { lines: [], areas: geometry.coordinates.map((polygon) => polygon.flat()) };
    case 'GeometryCollection': {
      const all = geometry.geometries.map(parts);
      return { lines: all.flatMap((one) => one.lines), areas: all.flatMap((one) => one.areas) };
    }
  }
}

/**
 * The tiles at zoom `z` a feature reaches, by tile ID with their column and row: those its points
 * and lines pass through, a long segment followed a tile at a time, and every tile of an area's
 * bounding box. A long line's bounding box would hold thousands of tiles it never crosses.
 */
export function reachedTiles(
  feature: Feature,
  z: number,
  into: Map<number, [number, number]>,
): void {
  const add = (lon: number, lat: number) => {
    const [x, y] = tileOf(lon, lat, z);
    into.set(zxyToTileId(z, x, y), [x, y]);
  };
  const { lines, areas } = parts(feature.geometry);
  for (const line of lines) {
    for (const [index, [lon = 0, lat = 0]] of line.entries()) {
      add(lon, lat);
      const [lastLon, lastLat] = line[index - 1] ?? [lon, lat];
      if (lastLon === undefined || lastLat === undefined) continue;
      // Points along the segment, closer than a tile apart, so that no tile it crosses is missed.
      const [fromX, fromY] = tileOf(lastLon, lastLat, z);
      const [toX, toY] = tileOf(lon, lat, z);
      const steps = 2 * Math.max(Math.abs(toX - fromX), Math.abs(toY - fromY));
      for (let step = 1; step < steps; step++) {
        const share = step / steps;
        add(lastLon + (lon - lastLon) * share, lastLat + (lat - lastLat) * share);
      }
    }
  }
  for (const area of areas) {
    // A loop, not Math.min(...): an outline can have more points than a call takes arguments.
    let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [lon = 0, lat = 0] of area) {
      west = Math.min(west, lon);
      east = Math.max(east, lon);
      south = Math.min(south, lat);
      north = Math.max(north, lat);
    }
    if (west > east) continue;
    const [left, top] = tileOf(west, north, z);
    const [right, bottom] = tileOf(east, south, z);
    for (let x = left; x <= right; x++) {
      for (let y = top; y <= bottom; y++) into.set(zxyToTileId(z, x, y), [x, y]);
    }
  }
}

/** A block of the map: its column and row, and the features that reach it, by layer name. */
export interface Block {
  readonly x: number;
  readonly y: number;
  readonly features: ReadonlyMap<string, Feature[]>;
}

/** The blocks at zoom `blockZoom` the layers' features reach, in the order of their tile IDs. */
function blocksOf(layers: readonly ArchiveLayer[], blockZoom: number): Block[] {
  const blocks = new Map<number, { x: number; y: number; features: Map<string, Feature[]> }>();
  for (const layer of layers) {
    for (const feature of layer.features.features) {
      const reached = new Map<number, [number, number]>();
      reachedTiles(feature, blockZoom, reached);
      for (const [id, [x, y]] of reached) {
        const block = blocks.get(id) ?? { x, y, features: new Map<string, Feature[]>() };
        blocks.set(id, block);
        const features = block.features.get(layer.name) ?? [];
        features.push(feature);
        block.features.set(layer.name, features);
      }
    }
  }
  return [...blocks].sort(([a], [b]) => a - b).map(([, block]) => block);
}

/**
 * The tiles at zoom `z` of one block, in the order of their tile IDs, as the tiler cuts them from
 * the block's features: a tile's descendants follow one another in that order, so block after
 * block keeps it.
 */
function* blockTiles(
  block: Block,
  z: number,
  blockZoom: number,
): Generator<[number, Parameters<typeof fromGeojsonVt>[0]]> {
  const cutters = [...block.features].map(([name, features]) => ({
    name,
    index: new GeoJSONVT(
      { type: 'FeatureCollection', features },
      {
        // Only this zoom: the tiler keeps less of each line.
        maxZoom: z,
        indexMaxZoom: blockZoom,
        extent: EXTENT,
        buffer: BUFFER,
        tolerance: 3,
      },
    ),
  }));
  const reached = new Map<number, [number, number]>();
  for (const features of block.features.values()) {
    for (const feature of features) reachedTiles(feature, z, reached);
  }
  const shift = z - blockZoom;
  for (const [id, [x, y]] of [...reached].sort(([a], [b]) => a - b)) {
    // A feature reaching this block reaches others too: their tiles are theirs.
    if (x >> shift !== block.x || y >> shift !== block.y) continue;
    const tile: Parameters<typeof fromGeojsonVt>[0] = {};
    for (const { name, index } of cutters) {
      const cut = index.getTile(z, x, y);
      if (cut !== null && cut.features.length > 0) tile[name] = cut;
    }
    if (Object.keys(tile).length > 0) yield [id, tile];
  }
}

/** Writes the layers to `path`; resolves to how many tiles hold some feature. */
export async function writeLayersArchive(
  path: string,
  layers: readonly ArchiveLayer[],
  info: ArchiveInfo,
): Promise<number> {
  return writeBlocksArchive(path, layers, info, (z, shown) => {
    const kept = layers.filter((layer) => shown.has(layer.name));
    return blocksOf(kept, Math.min(z, BLOCK_ZOOM));
  });
}

/**
 * Writes to `path` the tiles of the blocks `blocksAt` gives for each zoom, with the features of the
 * layers shown at it, in the order of their tile IDs; resolves to how many tiles hold some feature.
 */
export async function writeBlocksArchive(
  path: string,
  layers: readonly LayerInfo[],
  { bounds, metadata }: ArchiveInfo,
  blocksAt: (z: number, shown: ReadonlySet<string>) => Iterable<Block>,
): Promise<number> {
  const minZoom = Math.min(...layers.map((layer) => layer.minZoom));
  const maxZoom = Math.max(...layers.map((layer) => layer.maxZoom));
  const writer = await PmtilesWriter.create(path);
  for (let z = minZoom; z <= maxZoom; z++) {
    const shown = new Set(
      layers.filter((layer) => layer.minZoom <= z && z <= layer.maxZoom).map(({ name }) => name),
    );
    const blockZoom = Math.min(z, BLOCK_ZOOM);
    for (const block of blocksAt(z, shown)) {
      for (const [id, tile] of blockTiles(block, z, blockZoom)) {
        await writer.add(id, gzipSync(fromGeojsonVt(tile, { version: 2, extent: EXTENT })));
      }
    }
  }
  await writer.finish({
    minZoom,
    maxZoom,
    bounds,
    centerZoom: minZoom,
    metadata: {
      ...metadata,
      type: 'overlay',
      vector_layers: layers.map((layer) => ({
        id: layer.name,
        fields: layer.fields,
        minzoom: layer.minZoom,
        maxzoom: layer.maxZoom,
      })),
    },
  });
  return writer.tiles;
}
