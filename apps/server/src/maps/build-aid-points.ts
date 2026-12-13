// Builds the archive of aid points the server publishes at /maps/aid-points.pmtiles (ADR-0165):
// defibrillators, fire hydrants, drinking water and emergency landing sites (ADR-0170), as
// OpenStreetMap maps them in an area, which the app draws among its public services. The base
// map's builds leave them out. deploy/vps/openstreetmap-layer.sh runs it every week in the
// server's image:
//
//   node apps/server/src/maps/build-aid-points.ts --bbox=WEST,SOUTH,EAST,NORTH --out=FILE
//
// They are asked of the Overpass API (overpass.ts).

import { parseArgs } from 'node:util';

import type { Feature, Point } from 'geojson';

import { parseBounds, type Bounds } from './area.ts';
import { writeLayersArchive } from './geojson-archive.ts';
import { overpassElements, type OverpassElement } from './overpass.ts';

const AID_LAYER = 'point';
/** The zooms the app reads aid points at (map/tiles/sources.ts); it enlarges the last one. */
const MIN_ZOOM = 12;
const MAX_ZOOM = 14;

/** What is kept of each point, as the archive's metadata describes it. */
const FIELDS = {
  kind: 'String',
  name: 'String',
  where: 'String',
  hours: 'String',
  access: 'String',
  type: 'String',
} as const;

/** The kinds of aid point, and the OpenStreetMap tag each is mapped with. */
const KINDS = {
  defibrillator: ['emergency', 'defibrillator'],
  fire_hydrant: ['emergency', 'fire_hydrant'],
  drinking_water: ['amenity', 'drinking_water'],
  landing_site: ['emergency', 'landing_site'],
} as const;
type AidKind = keyof typeof KINDS;

const ATTRIBUTION =
  '<a href="https://www.openstreetmap.org/copyright" target="_blank">© OpenStreetMap</a>';

function query(cell: string): string {
  const parts = Object.values(KINDS).map(([key, value]) => `nwr["${key}"="${value}"](${cell});`);
  return `[out:json][timeout:600];(${parts.join('')});out center tags qt;`;
}

export function kindOf(tags: Readonly<Record<string, string>>): AidKind | null {
  for (const [kind, [key, value]] of Object.entries(KINDS)) {
    if (tags[key] === value) return kind as AidKind;
  }
  return null;
}

/** A point of OpenStreetMap as the archive keeps it, or null if it is none of the kinds. */
export function aidPoint(element: OverpassElement): Feature<Point> | null {
  const tags = element.tags ?? {};
  const kind = kindOf(tags);
  const lat = element.lat ?? element.center?.lat;
  const lon = element.lon ?? element.center?.lon;
  if (kind === null || lat === undefined || lon === undefined) return null;
  const kept: Record<string, string> = { kind };
  const keep = (name: keyof typeof FIELDS, value: string | undefined) => {
    if (value !== undefined && value.trim() !== '') kept[name] = value.trim();
  };
  keep('name', tags['name']);
  keep('where', tags['defibrillator:location'] ?? tags['description']);
  keep('hours', tags['opening_hours']);
  keep('access', tags['access']);
  keep('type', tags['fire_hydrant:type']);
  return {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [lon, lat] },
    properties: kept,
  };
}

async function build(bounds: Bounds, out: string): Promise<void> {
  const elements = await overpassElements(bounds, 'aid points', query, (done, of, found) => {
    process.stdout.write(`${String(done)}/${String(of)}: ${String(found)} elements\n`);
  });
  const points = elements.flatMap((element) => aidPoint(element) ?? []);
  const counts = Object.fromEntries(
    Object.keys(KINDS).map((kind) => [
      kind,
      points.filter((p) => p.properties?.['kind'] === kind).length,
    ]),
  );
  const tiles = await writeLayersArchive(
    out,
    [
      {
        name: AID_LAYER,
        features: { type: 'FeatureCollection', features: points },
        fields: FIELDS,
        minZoom: MIN_ZOOM,
        maxZoom: MAX_ZOOM,
      },
    ],
    {
      bounds,
      metadata: {
        name: 'Tesel aid points',
        description:
          'Defibrillators, fire hydrants, drinking water and emergency landing sites of OpenStreetMap',
        attribution: ATTRIBUTION,
        'tesel:counts': counts,
        'tesel:built': new Date().toISOString(),
      },
    },
  );
  process.stdout.write(`Aid points ready: ${JSON.stringify(counts)} in ${String(tiles)} tiles\n`);
}

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { bbox: { type: 'string' }, out: { type: 'string' } } });
  if (values.bbox === undefined || values.out === undefined) {
    throw new Error('usage: build-aid-points.ts --bbox=WEST,SOUTH,EAST,NORTH --out=FILE');
  }
  await build(parseBounds(values.bbox), values.out);
}

if (process.argv[1]?.endsWith('build-aid-points.ts')) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
