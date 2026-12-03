// Putting something in place of what the app reaches outside itself. The Android app stands in for
// browser APIs its web view lacks (native/android.ts, ADR-0125); the presentation simulator, for the
// world a group lives in: its server, its radios and where this device is (src/simulation, ADR-0169).

import type { RadioLink } from '@tesel/radio';

import type { SocketLike } from './sync/relay-types.ts';

/** Puts `value` where the web app looks for a browser API. */
export function standIn(target: object, name: string, value: unknown): void {
  Object.defineProperty(target, name, { value, configurable: true });
}

/**
 * What the app runs on in place of the real thing, where the page that mounts it gives one
 * (`App`'s `world`). Every part is used exactly as the real one: the app does not know.
 */
export interface StandInWorld {
  /** The app's database: one of the world's own, so nothing of it reaches the device's groups. */
  readonly database: string;
  /** The link to a group's server, in place of a WebSocket (protocol §8). */
  readonly relaySocket: (url: string) => SocketLike;
  /** The link to a radio, in place of the one the user picks over Bluetooth. */
  readonly radioLink: () => Promise<RadioLink>;
}
