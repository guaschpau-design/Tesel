// Builds the archive of landmarks the server publishes at /maps/landmarks.pmtiles (ADR-0170): what
// OpenStreetMap maps in an area that the base map's builds leave out and the topographic, tactical
// and urban maps draw:
// - high-voltage power lines, with their voltage, and their towers: obstacles to a helicopter or
//   a drone, and landmarks across country;
// - telecommunication masts: landmarks, and high ground for a radio repeater;
// - peaks, with their height;
// - rivers and streams that run dry (ramblas, barrancos): a dry riverbed floods at once in a storm,
//   and the base map's builds do not keep which ones run dry;
// - care homes for the elderly: where many people cannot leave on their own.
// deploy/vps/openstreetmap-layer.sh runs it every week in the server's image:
//
//   node apps/server/src/maps/build-landmarks.ts --bbox=WEST,SOUTH,EAST,NORTH --out=FILE
//
// They are asked of the Overpass API (overpass.ts). The area's landmarks do not fit in a build's
// memory: each element is turned into its landmarks as it comes, and they are kept on disk until
// the archive is cut (feature-spool.ts).

import { parseArgs } from 'node:util';

import { dirname } from 'node:path';

import type { Feature, Geometry, Position } from 'geojson';

import { parseBounds, type Bounds } from './area.ts';
import { FeatureSpool, writeSpooledArchive } from './feature-spool.ts';
import type { LayerInfo } from './geojson-archive.ts';
import { eachOverpassElement, type OverpassElement } from './overpass.ts';

/** The archive's layers, the zooms the app reads each at (map/style/landmarks.ts), and fields. */
const LAYERS = {
  power: { minZoom: 10, maxZoom: 14, fields: { voltage: 'Number' } },
  tower: { minZoom: 13, maxZoom: 14, fields: {} },
  mast: { minZoom: 12, maxZoom: 14, fields: { name: 'String', height: 'Number' } },
  peak: { minZoom: 10, maxZoom: 14, fields: { name: 'String', ele: 'Number' } },
  dry: { minZoom: 11, maxZoom: 14, fields: { name: 'String' } },
  care: { minZoom: 13, maxZoom: 14, fields: { name: 'String' } },
} as const satisfies Record<string, Omit<LayerInfo, 'name'>>;
export type LandmarkLayer = keyof typeof LAYERS;

const ATTRIBUTION =
  '<a href="https://www.openstreetmap.org/copyright" target="_blank">© OpenStreetMap</a>';

function query(cell: string): string {
  const parts = [
    `way["power"="line"](${cell});`,
    `nw["man_made"="mast"](${cell});`,
    `nw["man_made"="tower"]["tower:type"="communication"](${cell});`,
    `node["natural"="peak"]["ele"](${cell});`,
    `way["waterway"~"^(river|stream)$"]["intermittent"="yes"](${cell});`,
    `nw["social_facility"="nursing_home"](${cell});`,
    `nw["amenity"="nursing_home"](${cell});`,
  ];
  return `[out:json][timeout:600];(${parts.join('')});out tags geom qt;`;
}

/** The leading number of a tag's value, as "753", "753 m" or "45.5" write it; null for none. */
function numberOf(value: string | undefined): number | null {
  const match = /^\s*(-?\d+(?:\.\d+)?)/.exec(value ?? '');
  return match?.[1] === undefined ? null : Number(match[1]);
}

/** The highest voltage of a line, in kilovolts: "400000;220000" is 400. */
export function kilovolts(value: string | undefined): number | null {
  const volts = (value ?? '').split(';').map(numberOf);
  const highest = Math.max(...volts.filter((volt) => volt !== null));
  return Number.isFinite(highest) && highest > 0 ? Math.round(highest / 1000) : null;
}

function feature(geometry: Geometry, properties: Record<string, string | number | null>): Feature {
  const kept = Object.fromEntries(
    Object.entries(properties).filter(([, value]) => value !== null && value !== ''),
  );
  return { type: 'Feature', geometry, properties: kept };
}

/** Where an element is: a node's point, a way's line, or its middle for one taken as a point. */
function shape(element: OverpassElement): { readonly at: Position; readonly line: Position[] } {
  const line = (element.geometry ?? []).map(({ lat, lon }): Position => [lon, lat]);
  if (element.lat !== undefined && element.lon !== undefined) {
    return { at: [element.lon, element.lat], line };
  }
  let [lonSum, latSum] = [0, 0];
  for (const [lon = 0, lat = 0] of line) {
    lonSum += lon;
    latSum += lat;
  }
  return { at: line.length === 0 ? [] : [lonSum / line.length, latSum / line.length], line };
}

/** The landmarks one element of OpenStreetMap gives, by layer: none for what is none of them. */
export function landmarksOf(element: OverpassElement): [LandmarkLayer, Feature][] {
  const tags = element.tags ?? {};
  const name = tags['name']?.trim() ?? null;
  const { at, line } = shape(element);
  if (at.length === 0) return [];
  if (tags['power'] === 'line') {
    if (line.length < 2) return [];
    // A line's points are its towers, as OpenStreetMap maps them.
    return [
      [
        'power',
        feature({ type: 'LineString', coordinates: line }, { voltage: kilovolts(tags['voltage']) }),
      ],
      ['tower', feature({ type: 'MultiPoint', coordinates: line }, {})],
    ];
  }
  if (tags['man_made'] === 'mast' || tags['man_made'] === 'tower') {
    return [
      [
        'mast',
        feature({ type: 'Point', coordinates: at }, { name, height: numberOf(tags['height']) }),
      ],
    ];
  }
  if (tags['natural'] === 'peak') {
    const ele = numberOf(tags['ele']);
    if (ele === null) return [];
    return [['peak', feature({ type: 'Point', coordinates: at }, { name, ele: Math.round(ele) })]];
  }
  const watercourse = tags['waterway'] === 'river' || tags['waterway'] === 'stream';
  if (watercourse && tags['intermittent'] === 'yes') {
    if (line.length < 2) return [];
    return [['dry', feature({ type: 'LineString', coordinates: line }, { name })]];
  }
  if (tags['social_facility'] === 'nursing_home' || tags['amenity'] === 'nursing_home') {
    // A building or grounds drawn as an area, else a point.
    const [first, last] = [line[0], line.at(-1)];
    const closed = line.length >= 4 && first?.[0] === last?.[0] && first?.[1] === last?.[1];
    const geometry: Geometry = closed
      ? { type: 'Polygon', coordinates: [line] }
      : { type: 'Point', coordinates: at };
    return [['care', feature(geometry, { name })]];
  }
  return [];
}

async function build(bounds: Bounds, out: string): Promise<void> {
  const counts: Record<LandmarkLayer, number> = {
    power: 0,
    tower: 0,
    mast: 0,
    peak: 0,
    dry: 0,
    care: 0,
  };
  const spool = new FeatureSpool(dirname(out));
  try {
    const take = (element: OverpassElement) => {
      for (const [layer, landmark] of landmarksOf(element)) {
        counts[layer] += 1;
        spool.add(layer, landmark);
      }
    };
    await eachOverpassElement(bounds, 'landmarks', query, take, (done, of, found) => {
      process.stdout.write(`${String(done)}/${String(of)}: ${String(found)} elements\n`);
    });
    const layers = Object.entries(LAYERS).map(([name, layer]): LayerInfo => ({ name, ...layer }));
    const tiles = await writeSpooledArchive(out, layers, spool, {
      bounds,
      metadata: {
        name: 'Tesel landmarks',
        description:
          'Power lines and towers, telecommunication masts, peaks, dry streams and care homes of OpenStreetMap',
        attribution: ATTRIBUTION,
        'tesel:counts': counts,
        'tesel:built': new Date().toISOString(),
      },
    });
    process.stdout.write(`Landmarks ready: ${JSON.stringify(counts)} in ${String(tiles)} tiles\n`);
  } finally {
    spool.remove();
  }
}

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { bbox: { type: 'string' }, out: { type: 'string' } } });
  if (values.bbox === undefined || values.out === undefined) {
    throw new Error('usage: build-landmarks.ts --bbox=WEST,SOUTH,EAST,NORTH --out=FILE');
  }
  await build(parseBounds(values.bbox), values.out);
}

if (process.argv[1]?.endsWith('build-landmarks.ts')) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
