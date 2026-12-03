// Where the simulated device is: it stands in for the browser's Geolocation, as the Android app's
// does (lib/native), and gives every watch a fix at one fixed place, again every few seconds, as
// a phone left on a desk does.

import type { LatLon } from '@tesel/protocol';

import type { GeolocationSource } from '../../lib/position/device-location.svelte.ts';

/** Seconds between fixes. */
const FIX_EVERY_S = 5;
/** Metres the fixes are sure to: a phone indoors, by a window. */
const ACCURACY_M = 12;

export class SimulatedGps implements GeolocationSource {
  readonly #at: LatLon;
  readonly #watches = new Map<number, ReturnType<typeof setInterval>>();
  #nextId = 1;

  constructor(at: LatLon) {
    this.#at = at;
  }

  watchPosition(success: PositionCallback): number {
    const id = this.#nextId++;
    const fix = () => {
      success({
        coords: {
          latitude: this.#at.lat,
          longitude: this.#at.lon,
          accuracy: ACCURACY_M,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
        },
        timestamp: Date.now(),
      } as GeolocationPosition);
    };
    // The first fix a moment later, as from a GPS, never inside the call that asks for it.
    queueMicrotask(() => {
      if (this.#watches.has(id)) fix();
    });
    this.#watches.set(id, setInterval(fix, FIX_EVERY_S * 1000));
    return id;
  }

  clearWatch(id: number): void {
    clearInterval(this.#watches.get(id));
    this.#watches.delete(id);
  }
}
