// Whether what the camera view shows is in sight or behind something (ADR-0171): the ground, from
// the elevation tiles, as viewshed.ts sees it; and, close by, the buildings, with their heights.
// What is hidden is still shown, faded, so that no one is lost behind a hill or a block of flats.

import { eastNorthMeters, type PlaneOffset } from '@tesel/core';
import type { LatLon } from '@tesel/protocol';

import type { Heights } from '../terrain/elevation.ts';

/** Someone's eyes, or a phone held up, above the ground. */
export const EYE_ABOVE_GROUND_M = 1.6;
/** Ground this much above the line of sight hides what is beyond it: less is the elevation's noise. */
const GROUND_MARGIN_M = 3;
/** Points read along the way, at most, and no closer to each other than this. */
const MOST_STEPS = 40;
const SHORTEST_STEP_M = 30;
/** Buildings are looked at only this close: farther, the map has not loaded them. */
export const BUILDINGS_REACH_M = 1500;
/** The building this device is in, or the target is in, hides nothing. */
const OWN_BUILDING_M = 15;
/** A building of unknown height: two floors. */
const BUILDING_HEIGHT_M = 6;
/** The earth's radius, made larger by the air's bending of the light (as viewshed.ts). */
const SIGHT_RADIUS_M = 6_371_000 / (1 - 0.13);

/** A point with its height above sea level. */
export interface Spot {
  readonly at: LatLon;
  readonly height: number;
}

/**
 * Whether the ground hides `target` from `eye`, given the ground's elevations at even steps
 * between them (not at either end). An unknown elevation hides nothing.
 */
export function groundHides(
  eye: number,
  target: number,
  metres: number,
  ground: readonly (number | null)[],
): boolean {
  return ground.some((height, index) => {
    if (height === null) return false;
    const distance = ((index + 1) / (ground.length + 1)) * metres;
    const line = eye + ((target - eye) * distance) / metres;
    const drop = (distance * distance) / (2 * SIGHT_RADIUS_M);
    return height - drop > line + GROUND_MARGIN_M;
  });
}

/** The points read between `from` and `to` to see if the ground hides one from the other. */
export function stepsBetween(from: LatLon, to: LatLon, metres: number): LatLon[] {
  const count = Math.min(MOST_STEPS, Math.floor(metres / SHORTEST_STEP_M));
  return Array.from({ length: count }, (_, index) => {
    const share = (index + 1) / (count + 1);
    return {
      lat: from.lat + (to.lat - from.lat) * share,
      lon: from.lon + (to.lon - from.lon) * share,
    };
  });
}

/** Whether the ground hides `target` from `eye`, read from the elevation tiles. */
export async function groundHidesSpot(
  heights: Heights,
  eye: Spot,
  target: Spot,
  metres: number,
): Promise<boolean> {
  const steps = stepsBetween(eye.at, target.at, metres);
  if (steps.length === 0) return false;
  return groundHides(eye.height, target.height, metres, await heights.elevations(steps));
}

/** A building's outline, in metres east and north of the eye, and its height. */
export interface Footprint {
  readonly ring: readonly PlaneOffset[];
  readonly height: number;
}

/** A building's outline from its map feature, round the eye at `origin`. */
export function footprintOf(
  origin: LatLon,
  ring: readonly (readonly number[])[],
  height: number | null,
): Footprint {
  return {
    ring: ring.map(([lon = 0, lat = 0]) => eastNorthMeters(origin, { lat, lon })),
    height: height ?? BUILDING_HEIGHT_M,
  };
}

/**
 * Whether a building stands between the eye and `target`, `rise` metres above or below it, and
 * higher than the line of sight where it crosses it. The line runs from the eye, held up, to the
 * target's own eyes; the ground is taken as level between them, as it is in a town.
 */
export function buildingHides(
  target: PlaneOffset,
  rise: number,
  buildings: readonly Footprint[],
): boolean {
  const metres = Math.hypot(target.east, target.north);
  if (metres <= OWN_BUILDING_M * 2) return false;
  return buildings.some(({ ring, height }) =>
    ring.some((corner, index) => {
      const next = ring[(index + 1) % ring.length];
      if (next === undefined) return false;
      const share = crossing(target, corner, next);
      if (share === null) return false;
      const along = share * metres;
      if (along < OWN_BUILDING_M || metres - along < OWN_BUILDING_M) return false;
      return height > EYE_ABOVE_GROUND_M + rise * share;
    }),
  );
}

/**
 * Where the segment from the eye (0, 0) to `target` crosses the edge from `a` to `b`, as a share
 * of the way to the target, or null if it does not.
 */
function crossing(target: PlaneOffset, a: PlaneOffset, b: PlaneOffset): number | null {
  const edge = { east: b.east - a.east, north: b.north - a.north };
  const denominator = target.east * edge.north - target.north * edge.east;
  if (denominator === 0) return null;
  const share = (a.east * edge.north - a.north * edge.east) / denominator;
  const onEdge = (a.east * target.north - a.north * target.east) / denominator;
  return share >= 0 && share <= 1 && onEdge >= 0 && onEdge <= 1 ? share : null;
}
