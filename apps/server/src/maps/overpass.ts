// Asking the Overpass API for what OpenStreetMap maps in an area (build-aid-points.ts,
// build-landmarks.ts): a few degrees at a time, one request after another, as its rules ask; each
// part of its main instance, then of another, and tried again a few times before a build gives
// up. A part on the edge between two cells comes back in both: each element once.

import { attempt, fetchJson } from './fetching.ts';
import type { Bounds } from './area.ts';

/** Overpass's main instance, and another one with the same data if it does not answer. */
const OVERPASS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];
/** Degrees of longitude and latitude asked for at once: a city's hydrants in one answer. */
const CELL_DEGREES = 3;
/** Overpass asks those who are refused to wait before asking again. */
const FIRST_WAIT_MS = 30_000;

/** An element of OpenStreetMap as Overpass gives it, with `out tags center` or `out tags geom`. */
export interface OverpassElement {
  readonly type: string;
  readonly id: number;
  readonly lat?: number;
  readonly lon?: number;
  readonly center?: { readonly lat: number; readonly lon: number };
  readonly geometry?: readonly { readonly lat: number; readonly lon: number }[];
  readonly tags?: Readonly<Record<string, string>>;
}

/** The areas asked for one by one, `CELL_DEGREES` wide and high, as south, west, north, east. */
function cells([west, south, east, north]: Bounds): string[] {
  const all: string[] = [];
  for (let lon = west; lon < east; lon += CELL_DEGREES) {
    for (let lat = south; lat < north; lat += CELL_DEGREES) {
      const corners = [
        lat,
        lon,
        Math.min(lat + CELL_DEGREES, north),
        Math.min(lon + CELL_DEGREES, east),
      ];
      all.push(corners.map((value) => value.toFixed(4)).join(','));
    }
  }
  return all;
}

/** Asks each instance of Overpass in turn until one answers. */
async function ask(query: string, purpose: string): Promise<unknown> {
  let failure: unknown = null;
  for (const url of OVERPASS) {
    try {
      return await fetchJson(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': `Tesel (https://tesel.eu) ${purpose}, weekly`,
        },
        body: new URLSearchParams({ data: query }),
      });
    } catch (error) {
      failure = error;
    }
  }
  throw failure;
}

/**
 * Every element `query` finds in `bounds`, cell by cell, each once. `query` makes the request for
 * one cell, given as south, west, north, east; `progress` is told after each.
 */
export async function overpassElements(
  bounds: Bounds,
  purpose: string,
  query: (cell: string) => string,
  progress: (done: number, of: number, found: number) => void,
): Promise<OverpassElement[]> {
  const found: OverpassElement[] = [];
  const seen = new Set<string>();
  const all = cells(bounds);
  for (const [index, cell] of all.entries()) {
    const answer = await attempt(() => ask(query(cell), purpose), FIRST_WAIT_MS);
    const elements = (answer as { elements?: unknown }).elements;
    if (!Array.isArray(elements)) throw new Error(`Overpass answered no elements for ${cell}`);
    for (const element of elements as OverpassElement[]) {
      const key = `${element.type}/${String(element.id)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      found.push(element);
    }
    progress(index + 1, all.length, found.length);
  }
  return found;
}
