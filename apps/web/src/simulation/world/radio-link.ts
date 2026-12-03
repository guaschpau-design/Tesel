// The node of the simulated device: a radio link (the contract every kind of radio implements,
// @tesel/radio) that is connected as soon as it is asked, hears what the world puts on the air
// and hands the world what the app sends. It counts time on the air as a MeshCore node does, so
// the app's airtime budget fills as with a real one.

import { meshcoreAirtimeMs } from '@tesel/meshcore/air';
import type {
  RadioFamily,
  RadioLink,
  RadioLinkState,
  ReceivedFrame,
  SendOutcome,
} from '@tesel/radio';

/** Signal-to-noise ratio of what the simulated node hears, in dB: a clear link to a repeater. */
const SNR_DB = 6.5;

export class SimulatedRadioLink implements RadioLink {
  readonly family: RadioFamily = 'meshcore';
  state: RadioLinkState = 'disconnected';
  name: string | null = null;
  readonly #nodeName: string;
  readonly #onSend: (frame: Uint8Array) => void;
  /** The secret of the group's channel, once the app has configured it. */
  #channel: Uint8Array | null = null;
  readonly #receivers = new Set<(frame: ReceivedFrame) => void>();
  readonly #watchers = new Set<(state: RadioLinkState) => void>();

  /** `onSend` is given each frame the app puts on the air. */
  constructor(nodeName: string, onSend: (frame: Uint8Array) => void) {
    this.#nodeName = nodeName;
    this.#onSend = onSend;
  }

  connect(): Promise<void> {
    this.name = this.#nodeName;
    this.#become('ready');
    return Promise.resolve();
  }

  configureGroupChannel(_groupName: string, secret: Uint8Array): Promise<void> {
    this.#channel = secret;
    return Promise.resolve();
  }

  forgetChannels(): Promise<void> {
    return Promise.resolve();
  }

  send(frame: Uint8Array): Promise<SendOutcome> {
    if (this.state !== 'ready') return Promise.resolve({ status: 'failed', reason: 'not ready' });
    this.#onSend(frame);
    return Promise.resolve({ status: 'sent' });
  }

  airtimeMs(frameBytes: number): number {
    return meshcoreAirtimeMs(frameBytes);
  }

  onReceive(listener: (frame: ReceivedFrame) => void): () => void {
    this.#receivers.add(listener);
    return () => this.#receivers.delete(listener);
  }

  onStateChange(listener: (state: RadioLinkState) => void): () => void {
    this.#watchers.add(listener);
    return () => this.#watchers.delete(listener);
  }

  disconnect(): Promise<void> {
    this.#become('disconnected');
    return Promise.resolve();
  }

  /** A frame arrives over the air on the group's channel, if the node is on it. */
  hear(bytes: Uint8Array): void {
    const secret = this.#channel;
    if (this.state !== 'ready' || secret === null) return;
    for (const receive of this.#receivers) receive({ bytes, snr: SNR_DB, secret });
  }

  #become(state: RadioLinkState): void {
    this.state = state;
    for (const watch of this.#watchers) watch(state);
  }
}
