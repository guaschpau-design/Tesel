// The mesh of the simulated town: one channel every node shares, on which one packet goes at a
// time and takes as long as its time on the air, once for every hop. What waits goes in order of
// urgency, as the app's own scheduler sends it (@tesel/core's urgency): a call for help is never
// behind a queue of positions.

interface Packet {
  readonly frame: Uint8Array;
  readonly urgency: number;
  /** What this packet replaces while it waits: a member's older position, by the member. */
  readonly replaces: string | null;
  readonly order: number;
}

/** Hops of a packet from a member's node to this device's: through the town's repeater. */
const HOPS = 2;

export class SimulatedMesh {
  readonly #airtimeMs: (frameBytes: number) => number;
  readonly #deliver: (frame: Uint8Array) => void;
  readonly #later: (task: () => void, ms: number) => void;
  #waiting: Packet[] = [];
  #onAir = false;
  #sent = 0;

  constructor(
    airtimeMs: (frameBytes: number) => number,
    deliver: (frame: Uint8Array) => void,
    later: (task: () => void, ms: number) => void,
  ) {
    this.#airtimeMs = airtimeMs;
    this.#deliver = deliver;
    this.#later = later;
  }

  /**
   * Queues a packet; lower `urgency` goes first. With `replaces`, it takes the place of a packet
   * still waiting under the same name: of two positions of a member, only the newer is worth air.
   */
  send(frame: Uint8Array, urgency: number, replaces: string | null = null): void {
    if (replaces !== null) {
      this.#waiting = this.#waiting.filter((packet) => packet.replaces !== replaces);
    }
    this.#waiting.push({ frame, urgency, replaces, order: this.#sent++ });
    this.#next();
  }

  /** Puts the most urgent packet waiting on the air, if the air is free. */
  #next(): void {
    if (this.#onAir) return;
    const [packet] = this.#waiting.sort(
      (one, other) => one.urgency - other.urgency || one.order - other.order,
    );
    if (packet === undefined) return;
    this.#waiting = this.#waiting.slice(1);
    this.#onAir = true;
    this.#later(
      () => {
        this.#onAir = false;
        this.#deliver(packet.frame);
        this.#next();
      },
      this.#airtimeMs(packet.frame.length) * HOPS,
    );
  }
}
