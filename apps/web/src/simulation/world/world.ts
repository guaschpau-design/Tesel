// The world the simulated group lives in, all of it in the browser: the group's server and the
// node of this device (relay.ts, radio-link.ts), the phones of the simulated members, and the
// mobile network, which the presenter cuts and brings back. The app is mounted on it in place of
// the real one (lib/stand-in.ts) and cannot tell: every event is a real one, sealed with the
// group's keys, and arrives as from a server or over the air.
//
// With the network up, what the members send comes through the server. With it down, it comes
// over the mesh (mesh.ts), a packet at a time and positions seldom, as nodes send them; the
// server gets it all once the network is back, as it would from phones that kept it meanwhile.

import {
  decodeEvent,
  deriveGroupKeys,
  encodeEvent,
  eventKey,
  eventRefKey,
  generateIdentity,
  openEnvelope,
  openRadioFrame,
  sealEnvelope,
  sealRadioFrame,
  type EventRef,
  type GroupKeys,
  type Identity,
  type TeselEvent,
} from '@tesel/protocol';
import { urgencyOf } from '@tesel/core';
import type { EventDraft } from '@tesel/scenario';

import { SimulatedMesh } from './mesh.ts';
import { SimulatedRadioLink } from './radio-link.ts';
import { SimulatedRelay } from './relay.ts';

/** Seconds between the positions of one member that reach the mesh: nodes send them seldom. */
const MESH_POSITION_EVERY_S = 30;
/** The phone of a simulated member: its identity and how far its events are numbered. */
interface MemberDevice {
  readonly identity: Identity;
  seq: number;
  /** When its last position went over the mesh, in seconds since the epoch. */
  lastMeshPosition: number;
}

export interface WorldOptions {
  /** The secret of the simulated group, which the app's device holds too. */
  readonly secret: Uint8Array;
  /** The simulated members, by alias. */
  readonly members: readonly string[];
  /** The name this device's node goes by. */
  readonly nodeName: string;
  /** Runs `task` after `ms` milliseconds: the page's timers, or a test's. */
  readonly later?: (task: () => void, ms: number) => void;
  /**
   * Tells the app the network is back, as a browser does: with an `online` event, at which the
   * app tries its server again at once instead of at its next try.
   */
  readonly backOnline?: () => void;
}

export class SimulatedWorld {
  readonly relay: SimulatedRelay;
  readonly radio: SimulatedRadioLink;
  readonly #keys: GroupKeys;
  readonly #devices: ReadonlyMap<string, MemberDevice>;
  readonly #mesh: SimulatedMesh;
  readonly #backOnline: () => void;
  /** Events of the app's device already told, by reference: each comes by every way there is. */
  readonly #told = new Set<string>();
  #listeners: readonly ((event: TeselEvent) => void)[] = [];

  constructor(options: WorldOptions) {
    this.#keys = deriveGroupKeys(options.secret);
    this.#devices = new Map(
      options.members.map((alias) => [
        alias,
        { identity: generateIdentity(), seq: 0, lastMeshPosition: -Infinity },
      ]),
    );
    this.#backOnline = options.backOnline ?? (() => window.dispatchEvent(new Event('online')));
    const later = options.later ?? ((task, ms) => setTimeout(task, ms));
    this.relay = new SimulatedRelay((env) => {
      this.#heard(openEnvelope(this.#keys, env));
    }, later);
    this.radio = new SimulatedRadioLink(options.nodeName, (frame) => {
      this.#heard(openRadioFrame(this.#keys, frame));
    });
    this.#mesh = new SimulatedMesh(
      (frameBytes) => this.radio.airtimeMs(frameBytes),
      (frame) => {
        this.radio.hear(frame);
      },
      later,
    );
  }

  /** Whether the mobile network works: the group's server can be reached. */
  get networkUp(): boolean {
    return this.relay.up;
  }

  set networkUp(up: boolean) {
    if (up === this.relay.up) return;
    this.relay.up = up;
    if (up) this.#backOnline();
  }

  /** The identity of a simulated member. */
  identityOf(alias: string): Identity {
    return this.#device(alias).identity;
  }

  /**
   * A simulated member sends an event, stamped `time`, in seconds since the epoch: through the
   * server, and over the mesh too while the network is down. Returns the event's reference.
   */
  publish(alias: string, draft: EventDraft, time: number): EventRef {
    const device = this.#device(alias);
    device.seq += 1;
    const event = draft({ origin: device.identity.nodeId, seq: device.seq, time });
    const bytes = encodeEvent(event);
    if (!bytes.ok) throw new Error(`cannot encode ${event.type}: ${bytes.error.detail}`);
    this.relay.post(eventKey(this.#keys, event), sealEnvelope(this.#keys, bytes.value));
    if (!this.networkUp) this.#air(event, bytes.value, device);
    return { origin: event.origin, seq: event.seq };
  }

  /** Tells `listener` of each event the app's device sends, once, whichever way it came. */
  onAppEvent(listener: (event: TeselEvent) => void): void {
    this.#listeners = [...this.#listeners, listener];
  }

  /**
   * Puts an event on the mesh, which brings it to this device's node when its turn comes. A
   * member's positions go only now and then, and a newer one takes the place of one still waiting.
   */
  #air(event: TeselEvent, bytes: Uint8Array, device: MemberDevice): void {
    const frame = sealRadioFrame(this.#keys, bytes);
    // An event too large for a packet stays off the mesh, as in the app (protocol §5.2).
    if (frame === null) return;
    if (event.type !== 'position') {
      this.#mesh.send(frame, urgencyOf(event.type));
      return;
    }
    if (event.time - device.lastMeshPosition < MESH_POSITION_EVERY_S) return;
    device.lastMeshPosition = event.time;
    this.#mesh.send(frame, urgencyOf(event.type), event.origin);
  }

  /** What the app's device sent, opened; null for what was not sealed by the group. */
  #heard(bytes: Uint8Array | null): void {
    if (bytes === null) return;
    const event = decodeEvent(bytes);
    if (!event.ok) return;
    const key = eventRefKey(event.value);
    if (this.#told.has(key)) return;
    this.#told.add(key);
    for (const listener of this.#listeners) listener(event.value);
  }

  #device(alias: string): MemberDevice {
    const device = this.#devices.get(alias);
    if (device === undefined) throw new Error(`no simulated member ${alias}`);
    return device;
  }
}
