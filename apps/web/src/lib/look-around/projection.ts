// Where something around this device shows on the camera's picture (ADR-0171): straight ahead is
// the middle of the screen; a thing to the right of the camera's heading is to the right by the
// tangent of that angle, times the camera's focal length in screen pixels, and as much up for
// its height above the camera's line of sight. Heights come from the elevation, with the earth's
// curve, bent back a little by the air, lowering the farther things.

import { bearingDegrees, distanceMeters } from '@tesel/core';
import type { LatLon } from '@tesel/protocol';

import { turnDegrees, type CameraPose } from './pose.ts';

/**
 * A phone's main camera sees about this much along the long side of its picture: a lens like a
 * 26 mm one on a full frame camera.
 */
const CAMERA_LONG_SIDE_DEGREES = 65;
/** The earth's radius, made larger by the air's bending of the light (as viewshed.ts). */
const SIGHT_RADIUS_M = 6_371_000 / (1 - 0.13);
const RADIANS = Math.PI / 180;

/** The screen the picture fills, and the size of the camera's picture before it is fitted. */
export interface Screen {
  readonly width: number;
  readonly height: number;
  readonly videoWidth: number;
  readonly videoHeight: number;
}

/** Where this device's camera is: its place, its height above sea level, and its pose. */
export interface Eye {
  readonly at: LatLon;
  readonly height: number;
  readonly pose: CameraPose;
}

/** Where a thing is from the eye. */
export interface Sighting {
  readonly metres: number;
  readonly bearing: number;
  /** The turn from the camera's heading to it, in (-180, 180]: positive to the right. */
  readonly turn: number;
  /** On screen, in pixels from its top left corner; null when it is not in front of the camera. */
  readonly x: number | null;
  readonly y: number | null;
  /** Within the picture's sides. */
  readonly inView: boolean;
}

/**
 * The camera's focal length in screen pixels. The picture is fitted to cover the screen, so its
 * long side is cut to the screen or overflows it.
 */
export function focalPixels(screen: Screen): number {
  const scale = Math.max(screen.width / screen.videoWidth, screen.height / screen.videoHeight);
  const longSide = Math.max(screen.videoWidth, screen.videoHeight) * scale;
  return longSide / 2 / Math.tan((CAMERA_LONG_SIDE_DEGREES / 2) * RADIANS);
}

/** Where a thing at `at`, `height` metres above sea level, is seen from the eye. */
export function sight(eye: Eye, at: LatLon, height: number | null, screen: Screen): Sighting {
  const metres = distanceMeters(eye.at, at);
  const bearing = bearingDegrees(eye.at, at);
  const turn = turnDegrees(eye.pose.heading, bearing);
  // Behind the camera, or so close to its side that the tangent runs away, it is off the picture.
  if (Math.abs(turn) >= 80) return { metres, bearing, turn, x: null, y: null, inView: false };
  const focal = focalPixels(screen);
  const drop = (metres * metres) / (2 * SIGHT_RADIUS_M);
  // A thing of unknown height shows at the eye's own.
  const rise = height === null ? 0 : height - drop - eye.height;
  const above = Math.atan2(rise, Math.max(metres, 1)) / RADIANS;
  const x = screen.width / 2 + focal * Math.tan(turn * RADIANS);
  const y = screen.height / 2 - focal * Math.tan((above - eye.pose.pitch) * RADIANS);
  const inView = x >= 0 && x <= screen.width;
  return { metres, bearing, turn, x, y, inView };
}
