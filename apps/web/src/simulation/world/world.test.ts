import type { NodeId, TeselEvent } from '@tesel/protocol';
import { describe, expect, it } from 'vitest';

import { ListeningApp } from './listening-app.ts';
import { SimulatedWorld } from './world.ts';

const SECRET = new Uint8Array(16).fill(7);
const NOW = 1_800_000_000;

/** A world of two members whose mesh delivers when the test says, and the app's side of it. */
async function world(): Promise<{
  world: SimulatedWorld;
  app: ListeningApp;
  deliver: () => void;
  backOnline: () => number;
}> {
  let waiting: (() => void)[] = [];
  let announced = 0;
  const simulated = new SimulatedWorld({
    secret: SECRET,
    members: ['Marta', 'Jordi'],
    nodeName: 'Tesel N-0001',
    later: (task) => waiting.push(task),
    backOnline: () => (announced += 1),
  });
  const app = new ListeningApp(simulated, SECRET);
  await app.start();
  /** The mesh carries everything it has waiting, a packet after another. */
  const deliver = () => {
    while (waiting.length > 0) {
      const due = waiting;
      waiting = [];
      for (const task of due) task();
    }
  };
  return { world: simulated, app, deliver, backOnline: () => announced };
}

const chat = (world: SimulatedWorld, by: string, text: string, time = NOW) =>
  world.publish(by, (header) => ({ ...header, type: 'chat', text }), time);
const position = (world: SimulatedWorld, by: string, time: number) =>
  world.publish(
    by,
    (header) => ({
      ...header,
      type: 'position',
      lat: 41.14,
      lon: 1.39,
      accuracy: 6,
      heading: null,
      speed: null,
    }),
    time,
  );
const texts = (events: readonly TeselEvent[]) =>
  events.flatMap((event) => (event.type === 'chat' ? [event.text] : []));

describe('the simulated world', () => {
  it('brings the app what a member sends through the server, numbered by member', async () => {
    const { world: simulated, app } = await world();
    const first = chat(simulated, 'Marta', 'Hola');
    const second = chat(simulated, 'Marta', 'Seguimos');
    expect(texts(app.byRelay)).toEqual(['Hola', 'Seguimos']);
    expect(second).toEqual({ origin: first.origin, seq: first.seq + 1 });
    expect(app.byRelay[0]?.origin).toBe(simulated.identityOf('Marta').nodeId);
    expect(app.byMesh).toEqual([]);
  });

  it('closes the link to the server when the network goes, and opens none until it is back', async () => {
    const { world: simulated, app, deliver, backOnline } = await world();
    simulated.networkUp = false;
    // The link outlives the network by a moment, for the app to take what it was sent.
    expect(app.online).toBe(true);
    deliver();
    expect(app.online).toBe(false);
    await app.join();
    expect(app.online).toBe(false);
    simulated.networkUp = true;
    await Promise.resolve();
    // The link that was waiting opens, and the app is told to try again as a browser tells it.
    expect(app.online).toBe(true);
    expect(backOnline()).toBe(1);
  });

  it('carries on over the mesh while the network is down, and catches the server up after', async () => {
    const { world: simulated, app, deliver } = await world();
    chat(simulated, 'Marta', 'Con red');
    simulated.networkUp = false;
    chat(simulated, 'Jordi', 'Por la malla');
    // On the air it takes a moment: nothing has arrived yet.
    expect(app.byMesh).toEqual([]);
    deliver();
    expect(texts(app.byMesh)).toEqual(['Por la malla']);
    expect(texts(app.byRelay)).toEqual(['Con red']);
    simulated.networkUp = true;
    await app.join();
    expect(texts(app.byRelay)).toEqual(['Con red', 'Por la malla']);
  });

  it('sends positions over the mesh only now and then, and what is urgent ahead of them', async () => {
    const { world: simulated, app, deliver } = await world();
    simulated.networkUp = false;
    // The first goes on the air at once; of the rest, a member's newest, after everything else.
    for (const seconds of [0, 5, 10, 31, 62]) position(simulated, 'Jordi', NOW + seconds);
    position(simulated, 'Marta', NOW + 5);
    chat(simulated, 'Marta', 'Seguimos', NOW + 63);
    simulated.publish(
      'Jordi',
      (header) => ({
        ...header,
        type: 'sos',
        kind: 'medical',
        lat: 41.14,
        lon: 1.39,
        accuracy: 6,
        text: '',
      }),
      NOW + 64,
    );
    deliver();
    expect(app.byMesh.map((event) => [event.type, event.time - NOW])).toEqual([
      ['position', 0],
      ['sos', 64],
      ['chat', 63],
      ['position', 62],
      ['position', 5],
    ]);
  });

  it('tells what the app sends once, whichever way it comes', async () => {
    const { world: simulated, app } = await world();
    const heard: TeselEvent[] = [];
    simulated.onAppEvent((event) => heard.push(event));
    const call: TeselEvent = {
      origin: 'a1a1a1a1' as NodeId,
      seq: 1,
      time: NOW,
      type: 'roll-call',
      text: '',
    };
    await app.send(call, 'mesh');
    await app.send(call, 'relay');
    await app.send({ ...call, seq: 2 }, 'relay');
    expect(heard.map((event) => event.seq)).toEqual([1, 2]);
  });
});
