// For tests: the app's side of the simulated world, without the app. It joins the group on the
// world's relay and links its node, as the app does, and keeps what arrives each way, opened.

import {
  decodeEvent,
  deriveGroupKeys,
  encodeEvent,
  encodeRelayMessage,
  eventKey,
  openEnvelope,
  openRadioFrame,
  parseServerMessage,
  sealEnvelope,
  sealRadioFrame,
  type GroupKeys,
  type TeselEvent,
} from '@tesel/protocol';

import type { SocketLike } from '../../lib/sync/relay-types.ts';
import type { SimulatedWorld } from './world.ts';

export class ListeningApp {
  /** What came through the relay, and what came over the air, in the order it came. */
  readonly byRelay: TeselEvent[] = [];
  readonly byMesh: TeselEvent[] = [];
  /** The cursor the relay last gave: where to join from next time. */
  cursor = 0;
  /** Whether the link to the relay is open. */
  online = false;
  readonly #world: SimulatedWorld;
  readonly #secret: Uint8Array;
  readonly #keys: GroupKeys;
  #socket: SocketLike | null = null;

  constructor(world: SimulatedWorld, secret: Uint8Array) {
    this.#world = world;
    this.#secret = secret;
    this.#keys = deriveGroupKeys(secret);
  }

  /** Links the node and joins the group on the relay, from the last cursor. */
  async start(): Promise<void> {
    const { radio } = this.#world;
    radio.onReceive(({ bytes }) => {
      this.#take(openRadioFrame(this.#keys, bytes), this.byMesh);
    });
    await radio.connect();
    await radio.configureGroupChannel('group', this.#secret);
    await this.join();
  }

  /** Opens a link to the relay and joins; resolves once the relay has had time to answer. */
  async join(): Promise<void> {
    const socket = this.#world.relay.socket();
    this.#socket = socket;
    socket.onopen = () => {
      this.online = true;
      socket.send(encodeRelayMessage({ t: 'join', group: this.#keys.groupId, after: this.cursor }));
    };
    socket.onmessage = ({ data }) => {
      const message = parseServerMessage(String(data));
      if (message?.t === 'env') {
        this.cursor = message.cursor;
        this.#take(openEnvelope(this.#keys, message.env), this.byRelay);
      }
    };
    socket.onclose = () => {
      this.online = false;
    };
    await Promise.resolve();
  }

  /** Sends an event of the app's own: pushed to the relay, or put on the air. */
  async send(event: TeselEvent, by: 'relay' | 'mesh'): Promise<void> {
    const bytes = encodeEvent(event);
    if (!bytes.ok) throw new Error(bytes.error.detail);
    if (by === 'relay') {
      const key = eventKey(this.#keys, event);
      const env = sealEnvelope(this.#keys, bytes.value);
      this.#socket?.send(encodeRelayMessage({ t: 'push', key, env }));
      return;
    }
    const frame = sealRadioFrame(this.#keys, bytes.value);
    if (frame === null) throw new Error('too large for a frame');
    await this.#world.radio.send(frame);
  }

  #take(bytes: Uint8Array | null, into: TeselEvent[]): void {
    const event = bytes === null ? null : decodeEvent(bytes);
    if (event?.ok) into.push(event.value);
  }
}
