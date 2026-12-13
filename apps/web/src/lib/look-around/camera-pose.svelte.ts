// The camera's pose while the camera view is open (ADR-0171), read from the phone's orientation
// as it comes (pose.ts) and eased, so that labels glide rather than shake. On Android only the
// absolute orientation is tied to north; on an iPhone the plain one carries the compass, and its
// accuracy, which says when the compass needs the phone waved in a figure of eight.

import {
  cameraPitch,
  cameraPose,
  easedPose,
  type CameraPose,
  type OrientationReading,
} from './pose.ts';

/** Each reading moves the pose this share of the way to it. */
const EASING = 0.3;
/** A compass less sure than this, in degrees, needs calibrating. */
const UNSURE_DEGREES = 25;

interface WebkitReading extends OrientationReading {
  /** Degrees either way the iPhone's compass may be off; negative when it cannot tell. */
  readonly webkitCompassAccuracy?: number;
}

export class CameraPoseReader {
  pose: CameraPose | null = $state.raw(null);
  /** How far the camera looks above the horizon, known even straight down, with no heading. */
  pitch: number | null = $state(null);
  /** The compass says it is unsure: the view asks for it to be calibrated. */
  unsure = $state(false);
  /** An absolute reading came: the plain ones, not tied to north, are not needed then. */
  #absolute = false;

  readonly #listen = (event: Event): void => {
    const reading = event as DeviceOrientationEvent & WebkitReading;
    if (event.type === 'deviceorientationabsolute') this.#absolute = true;
    else if (this.#absolute) return;
    this.pitch = cameraPitch(reading);
    const next = cameraPose(reading);
    if (next === null) return;
    this.pose = easedPose(this.pose, next, EASING);
    const accuracy = reading.webkitCompassAccuracy;
    if (typeof accuracy === 'number') this.unsure = accuracy < 0 || accuracy > UNSURE_DEGREES;
  };

  /** Reads the orientation until the returned function is called. */
  start(): () => void {
    window.addEventListener('deviceorientationabsolute', this.#listen);
    window.addEventListener('deviceorientation', this.#listen);
    return () => {
      window.removeEventListener('deviceorientationabsolute', this.#listen);
      window.removeEventListener('deviceorientation', this.#listen);
      this.pose = null;
      this.pitch = null;
    };
  }
}
