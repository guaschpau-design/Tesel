// The server of the simulated group, in the browser: it speaks to the app as a Tesel server does
// (protocol §8), through sockets it hands out in place of WebSockets, and keeps the envelopes of
// the simulated members to pass on. While the network is down, as the presenter cuts it, its
// sockets close and no new one opens; what the members send meanwhile waits in it, as it would
// in their phones, and reaches the app when the network is back. The sockets close a moment after
// the network goes: the app drops what it has received and not yet taken when its link closes,
// and what was sent just before the cut is part of the picture the cut should leave.

import {
  encodeRelayMessage,
  parseClientMessage,
  toBase64url,
  STORE_ID_SIZE,
  type ServerMessage,
} from '@tesel/protocol';

import type { SocketLike } from '../../lib/sync/relay-types.ts';

/** Milliseconds a link outlives the network: time for the app to take what it was sent. */
const CLOSES_AFTER_MS = 500;

interface Envelope {
  readonly key: Uint8Array;
  readonly env: Uint8Array;
}

/** One link of the app to the relay: opened if the network is up, and closed when it goes. */
class RelaySocket implements SocketLike {
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  /** Whether the app has joined the group on this link: envelopes go to it from then on. */
  joined = false;
  #open = false;
  #closed = false;
  readonly #relay: SimulatedRelay;

  constructor(relay: SimulatedRelay) {
    this.#relay = relay;
  }

  /** The link opens, unless it is open: the app hears of it a moment later, as from a network. */
  open(): void {
    queueMicrotask(() => {
      if (this.#closed || this.#open) return;
      this.#open = true;
      this.onopen?.(new Event('open'));
    });
  }

  send(text: string): void {
    if (this.#open) this.#relay.received(this, text);
  }

  /** Closed by the app. */
  close(): void {
    this.#closed = true;
    this.#open = false;
    this.#relay.forget(this);
  }

  /** Closed by the network going down: the app is told. */
  drop(): void {
    if (this.#closed) return;
    this.close();
    // The app reads nothing of the event, only that the link closed.
    this.onclose?.(new Event('close') as CloseEvent);
  }

  tell(message: ServerMessage): void {
    if (!this.#open) return;
    this.onmessage?.(new MessageEvent('message', { data: encodeRelayMessage(message) }));
  }
}

export class SimulatedRelay {
  /** The server's store, as it tells it: one for as long as the page lives. */
  readonly #store = toBase64url(new Uint8Array(STORE_ID_SIZE));
  /** Every envelope stored, in order: the cursor of each is its place, from 1. */
  readonly #envelopes: Envelope[] = [];
  readonly #sockets = new Set<RelaySocket>();
  readonly #onPush: (env: Uint8Array) => void;
  #up = true;
  #tellCaughtUp: () => void = () => undefined;
  /**
   * Resolves once the app has taken everything stored when it joined: at its first push, which it
   * sends only after the backlog is in (it always has something to push then, as it announces
   * itself to a group it opens for the first time). A link cut before that loses the backlog the
   * app has received but not yet taken.
   */
  readonly caughtUp = new Promise<void>((resolve) => {
    this.#tellCaughtUp = resolve;
  });

  readonly #later: (task: () => void, ms: number) => void;

  /**
   * `onPush` is given each envelope the app pushes: what this device tells its group. `later` runs
   * a task after some milliseconds.
   */
  constructor(onPush: (env: Uint8Array) => void, later: (task: () => void, ms: number) => void) {
    this.#onPush = onPush;
    this.#later = later;
  }

  /** A link to the relay, in place of a WebSocket: every address leads to this one server. */
  readonly socket = (): SocketLike => {
    const socket = new RelaySocket(this);
    this.#sockets.add(socket);
    if (this.#up) socket.open();
    return socket;
  };

  get up(): boolean {
    return this.#up;
  }

  /**
   * The network goes down, or comes back. Down, nothing more is passed on, and the links close a
   * moment later; back, the links still waiting open.
   */
  set up(up: boolean) {
    if (up === this.#up) return;
    this.#up = up;
    if (up) {
      for (const socket of this.#sockets) socket.open();
      return;
    }
    this.#later(() => {
      if (this.#up) return;
      for (const socket of [...this.#sockets]) socket.drop();
    }, CLOSES_AFTER_MS);
  }

  /** Stores an envelope of a simulated member and, with the network up, passes it on to the app. */
  post(key: Uint8Array, env: Uint8Array): void {
    this.#envelopes.push({ key, env });
    const cursor = this.#envelopes.length;
    if (!this.#up) return;
    for (const socket of this.#sockets) {
      if (socket.joined) socket.tell({ t: 'env', cursor, key, env });
    }
  }

  /** A message of the app on one of its links. */
  received(socket: RelaySocket, text: string): void {
    const message = parseClientMessage(text);
    if (!message.ok) return;
    switch (message.value.t) {
      case 'ping':
        socket.tell({ t: 'pong' });
        return;
      case 'join': {
        const { after } = message.value;
        // The backlog first, then word that it is all there, and from then on what is posted.
        this.#envelopes.slice(after).forEach(({ key, env }, index) => {
          socket.tell({ t: 'env', cursor: after + index + 1, key, env });
        });
        socket.tell({ t: 'synced', cursor: this.#envelopes.length, store: this.#store });
        socket.joined = true;
        return;
      }
      case 'push':
        // The app's own envelopes are not kept: it has them, and nobody else reads this relay.
        socket.tell({ t: 'stored', key: message.value.key });
        this.#tellCaughtUp();
        this.#onPush(message.value.env);
    }
  }

  forget(socket: RelaySocket): void {
    this.#sockets.delete(socket);
  }
}
