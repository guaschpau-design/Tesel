// Where a simulated member is, from moment to moment: standing still, or going along a way at
// their pace and stopping at its end. The stage sets them off (stage.ts); the way comes from the
// streets (streets.ts).

import { bearingDegrees, distanceMeters, pathMeters } from '@tesel/core';
import type { LatLon } from '@tesel/protocol';
import { pointAlong, WALKING_SPEED } from '@tesel/scenario';

export class Walker {
  /** Metres per second along the way now. */
  #speed = WALKING_SPEED;
  #way: readonly LatLon[];
  /** When the walker set off along the way, in seconds on the stage's clock. */
  #since = 0;

  constructor(at: LatLon) {
    this.#way = [at];
  }

  /** Where the walker is at `now`, in seconds. */
  at(now: number): LatLon {
    const first = this.#way[0];
    if (first === undefined) throw new Error('a walker with nowhere to be');
    return pointAlong(this.#way, Math.max(0, now - this.#since) * this.#speed);
  }

  /** Sets off at `now` along `way`, from wherever the walker is then, at `speed`. */
  go(way: readonly LatLon[], now: number, speed: number): void {
    this.#way = [this.at(now), ...way];
    this.#since = now;
    this.#speed = speed;
  }

  /** Is at the end of their way at once, as after walking it all. */
  arrive(now: number): void {
    const end = this.#way.at(-1);
    if (end === undefined) return;
    this.#way = [end];
    this.#since = now;
  }

  /** Whether the walker is still on their way at `now`. */
  moving(now: number): boolean {
    return now < this.#since + pathMeters(this.#way) / this.#speed;
  }

  /**
   * Which way the walker goes at `now`, in whole degrees from true north, and how fast, as a
   * phone's GPS gives them; both null standing still.
   */
  motion(now: number): { heading: number | null; speed: number | null } {
    const here = this.at(now);
    const next = this.at(now + 1);
    if (!this.moving(now) || distanceMeters(here, next) === 0)
      return { heading: null, speed: null };
    return { heading: Math.round(bearingDegrees(here, next)) % 360, speed: this.#speed };
  }
}
