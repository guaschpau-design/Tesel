// Asking the Overpass API for what OpenStreetMap maps in an area (build-aid-points.ts,
// build-landmarks.ts): a few degrees at a time, one request after another, as its rules ask; each
// part of its main instance, then of another, and tried again a few times. A part Overpass cannot
// answer whole, too full for its memory or its time (a region's thousands of dry streams), is
// asked again in four quarters, and those in four again, before a build gives up. A part on the
// edge between two cells comes back in both: each element once.

import type { Bounds } from './area.ts';
import { attempt } from './fetching.ts';

/** Overpass's main instance, and another one with the same data if it does not answer. */
const OVERPASS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];
/** Degrees of longitude and latitude asked for at once: a city's hydrants in one answer. */
const CELL_DEGREES = 3;
/** A cell is split in quarters at most this many times: 3° down to 0.75°. */
const MOST_SPLITS = 2;
/** Overpass asks those who are refused to wait before asking again. */
const FIRST_WAIT_MS = 30_000;
/** How much of what Overpass said instead of an answer goes into the build's log. */
const SAID_CHARACTERS = 200;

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

/** The areas asked for one by one, `CELL_DEGREES` wide and high. */
function cells([west, south, east, north]: Bounds): Bounds[] {
  const all: Bounds[] = [];
  for (let lon = west; lon < east; lon += CELL_DEGREES) {
    for (let lat = south; lat < north; lat += CELL_DEGREES) {
      all.push([lon, lat, Math.min(lon + CELL_DEGREES, east), Math.min(lat + CELL_DEGREES, north)]);
    }
  }
  return all;
}

/** A cell's four quarters. */
export function quarters([west, south, east, north]: Bounds): Bounds[] {
  const lon = (west + east) / 2;
  const lat = (south + north) / 2;
  return [
    [west, south, lon, lat],
    [west, lat, lon, north],
    [lon, south, east, lat],
    [lon, lat, east, north],
  ];
}

/** A cell as Overpass writes an area: south, west, north, east. */
function overpassArea([west, south, east, north]: Bounds): string {
  return [south, west, north, east].map((value) => value.toFixed(4)).join(',');
}

/** What Overpass said instead of an answer, its tags left out, short enough for a log. */
export function saidInstead(text: string): string {
  const words = text
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/giu, ' ')
    .replace(/<[^>]*>/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
  const error = /(runtime )?error[\s\S]*/iu.exec(words)?.[0] ?? words;
  return error.slice(0, SAID_CHARACTERS);
}

/**
 * The elements of an answer of Overpass. An answer that is not JSON, or that says it stopped
 * part way ("remark": "runtime error…", its elements cut short), is an error, with what it said.
 */
export function elementsOf(text: string, area: string): OverpassElement[] {
  let answer: unknown;
  try {
    answer = JSON.parse(text);
  } catch {
    throw new Error(`Overpass did not answer for ${area}: ${saidInstead(text)}`);
  }
  const { elements, remark } = answer as { elements?: unknown; remark?: unknown };
  if (typeof remark === 'string' && /error/iu.test(remark)) {
    throw new Error(`Overpass stopped part way for ${area}: ${remark.slice(0, SAID_CHARACTERS)}`);
  }
  if (!Array.isArray(elements)) throw new Error(`Overpass answered no elements for ${area}`);
  return elements as OverpassElement[];
}

/** Asks each instance of Overpass in turn until one answers. */
async function ask(query: string, area: string, purpose: string): Promise<OverpassElement[]> {
  let failure: unknown = null;
  for (const url of OVERPASS) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': `Tesel (https://tesel.eu) ${purpose}, weekly`,
        },
        body: new URLSearchParams({ data: query }),
      });
      if (!response.ok) throw new Error(`${url} answered ${String(response.status)} for ${area}`);
      return elementsOf(await response.text(), area);
    } catch (error) {
      failure = error;
    }
  }
  throw failure;
}

/** Every element `query` finds in `cell`, asked again in quarters if Overpass cannot answer it. */
async function elementsIn(
  cell: Bounds,
  splits: number,
  ask: (cell: Bounds) => Promise<OverpassElement[]>,
  firstWaitMs: number,
): Promise<OverpassElement[]> {
  try {
    return await attempt(() => ask(cell), firstWaitMs);
  } catch (error) {
    if (splits >= MOST_SPLITS) throw error;
    const message = error instanceof Error ? error.message : String(error);
    process.stdout.write(`${message}; asking again in quarters\n`);
    const parts: OverpassElement[][] = [];
    for (const quarter of quarters(cell)) {
      parts.push(await elementsIn(quarter, splits + 1, ask, firstWaitMs));
    }
    return parts.flat();
  }
}

/** An element's place among all of OpenStreetMap's, as one number: a string each would cost more. */
function keyOf(element: OverpassElement): number {
  const kind = element.type === 'node' ? 0 : element.type === 'way' ? 1 : 2;
  // Ids stay below 2^40: times three, still exact in a number.
  return element.id * 3 + kind;
}

/**
 * Hands `take` every element `query` finds in `bounds`, cell by cell, each once, and keeps none:
 * what is kept is `take`'s to choose, so that a country's elements need not all be in memory at
 * once (the landmarks of Spain did not fit, ADR-0170). `query` makes the request for one cell,
 * given as south, west, north, east; `progress` is told after each. Resolves to how many there were.
 */
export async function eachOverpassElement(
  bounds: Bounds,
  purpose: string,
  query: (cell: string) => string,
  take: (element: OverpassElement) => void,
  progress: (done: number, of: number, found: number) => void,
  firstWaitMs = FIRST_WAIT_MS,
): Promise<number> {
  const seen = new Set<number>();
  const all = cells(bounds);
  const askFor = (cell: Bounds) => {
    const area = overpassArea(cell);
    return ask(query(area), area, purpose);
  };
  for (const [index, cell] of all.entries()) {
    for (const element of await elementsIn(cell, 0, askFor, firstWaitMs)) {
      const key = keyOf(element);
      if (seen.has(key)) continue;
      seen.add(key);
      take(element);
    }
    progress(index + 1, all.length, seen.size);
  }
  return seen.size;
}

/** Every element `query` finds in `bounds`, each once, all kept: for a few thousand at most. */
export async function overpassElements(
  bounds: Bounds,
  purpose: string,
  query: (cell: string) => string,
  progress: (done: number, of: number, found: number) => void,
  firstWaitMs = FIRST_WAIT_MS,
): Promise<OverpassElement[]> {
  const found: OverpassElement[] = [];
  await eachOverpassElement(
    bounds,
    purpose,
    query,
    (element) => found.push(element),
    progress,
    firstWaitMs,
  );
  return found;
}
