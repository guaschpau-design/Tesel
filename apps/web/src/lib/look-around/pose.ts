// Where the back camera points, from the phone's orientation (ADR-0171): its heading, degrees
// clockwise from true north, and how far above the horizon it looks, in degrees (down is
// negative). Browsers give the orientation as three angles, alpha, beta and gamma, turning the
// earth's frame (east, north, up) into the phone's; the camera looks out of the phone's back,
// along its own -z. On Android alpha is tied to north (the absolute orientation); on an iPhone it
// is not, and `webkitCompassHeading` gives the heading instead.

export interface CameraPose {
  readonly heading: number;
  readonly pitch: number;
}

export interface OrientationReading {
  readonly alpha: number | null;
  readonly beta: number | null;
  readonly gamma: number | null;
  readonly absolute: boolean;
  readonly webkitCompassHeading?: number;
}

const RADIANS = Math.PI / 180;

/**
 * How far above the horizon the camera looks, in degrees, down negative, or null if the reading
 * does not say. Its height in the earth's frame needs no alpha, so no compass.
 */
export function cameraPitch(reading: OrientationReading): number | null {
  const { beta, gamma } = reading;
  if (beta === null || gamma === null) return null;
  // The camera's direction in the earth's frame is minus the third column of the rotation
  // Rz(alpha) · Rx(beta) · Ry(gamma).
  const up = -Math.cos(beta * RADIANS) * Math.cos(gamma * RADIANS);
  return Math.asin(Math.max(-1, Math.min(1, up))) / RADIANS;
}

/** The way the camera points, or null if the reading does not say. */
export function cameraPose(reading: OrientationReading): CameraPose | null {
  const { alpha, beta, gamma } = reading;
  const pitch = cameraPitch(reading);
  if (beta === null || gamma === null || pitch === null) return null;
  const [b, g] = [beta * RADIANS, gamma * RADIANS];
  let heading: number | null = null;
  if (typeof reading.webkitCompassHeading === 'number') {
    heading = reading.webkitCompassHeading;
  } else if (reading.absolute && alpha !== null) {
    const a = alpha * RADIANS;
    const east = -Math.cos(a) * Math.sin(g) - Math.sin(a) * Math.sin(b) * Math.cos(g);
    const north = -Math.sin(a) * Math.sin(g) + Math.cos(a) * Math.sin(b) * Math.cos(g);
    // Straight down or up, the camera has no heading of its own.
    if (Math.hypot(east, north) < 1e-6) return null;
    heading = Math.atan2(east, north) / RADIANS;
  }
  if (heading === null) return null;
  return { heading: normalDegrees(heading), pitch };
}

/** An angle in [0, 360). */
export function normalDegrees(degrees: number): number {
  return ((degrees % 360) + 360) % 360;
}

/** The turn from `from` to `to`, in (-180, 180]: positive to the right. */
export function turnDegrees(from: number, to: number): number {
  const turn = normalDegrees(to - from);
  return turn > 180 ? turn - 360 : turn;
}

/**
 * The pose eased towards a new reading, by `share` of the way: a compass reading jitters by a few
 * degrees, which would shake every label. Turns go the short way round north.
 */
export function easedPose(
  previous: CameraPose | null,
  next: CameraPose,
  share: number,
): CameraPose {
  if (previous === null) return next;
  return {
    heading: normalDegrees(previous.heading + turnDegrees(previous.heading, next.heading) * share),
    pitch: previous.pitch + (next.pitch - previous.pitch) * share,
  };
}
