import { distanceMeters, offsetMeters } from '@tesel/core';
import { SymbolCode, type LatLon, type NodeId, type TeselEvent } from '@tesel/protocol';
import { WalkNetwork } from '@tesel/scenario';
import { describe, expect, it } from 'vitest';

import { answerTheViewer } from './answers.ts';
import type { Show } from './show.ts';
import { Stage } from './stage.ts';
import { ListeningApp } from './world/listening-app.ts';
import { SimulatedWorld } from './world/world.ts';

const SECRET = new Uint8Array(16).fill(7);
const NOW = 1_800_000_000;
const VIEWER = 'a1a1a1a1' as NodeId;
const CORNER = { lat: 41.14, lon: 1.39 };
/** A point `north` and `east` metres from the corner. */
const at = (north: number, east: number): LatLon => offsetMeters(CORNER, north, east);

/** Three streets each way, 100 m apart: four blocks of houses between them. */
const STREETS = WalkNetwork.from(
  [0, 100, 200].flatMap((offset) => [
    [at(offset, 0), at(offset, 200)],
    [at(0, offset), at(200, offset)],
  ]),
);

const SHOW: Show = {
  group: 'Pruebas',
  viewer: { alias: 'Sala', at: at(100, 100) },
  node: 'Tesel N-0001',
  reach: 300,
  members: [
    {
      alias: 'Marta',
      role: 'coordinator',
      at: at(0, 0),
      profile: 'police',
      equipment: [],
      battery: 80,
    },
    { alias: 'Jordi', at: at(0, 0), profile: 'volunteer', equipment: ['light'], battery: 60 },
  ],
  moments: [
    {
      title: 'Organizar',
      caption: 'Se reparte el trabajo.',
      network: 'up',
      steps: [
        {
          at: 2,
          by: 'Marta',
          action: {
            type: 'task',
            id: 'close',
            text: 'Cortar el paso',
            assignee: 'Jordi',
            // Inside a block: the task is on the nearest street.
            place: { kind: 'point', at: at(150, 190) },
          },
        },
        { at: 4, by: 'Jordi', action: { type: 'go', to: at(100, 100), speed: 10 } },
        { at: 40, by: 'Jordi', action: { type: 'task-status', of: 'close', status: 'done' } },
      ],
    },
    {
      title: 'Cae la red',
      caption: 'Sigue por la malla.',
      network: 'down',
      steps: [
        { at: 1, by: 'Marta', action: { type: 'chat', text: 'Seguimos por la malla' } },
        { at: 2, by: 'Jordi', action: { type: 'sos', id: 'fall', kind: 'medical', text: 'Caída' } },
        {
          at: 3,
          by: 'Marta',
          action: {
            type: 'marker',
            id: 'cut',
            symbol: SymbolCode.BLOCKED_ROAD,
            label: 'Cortado',
            where: at(150, 190),
          },
        },
      ],
    },
  ],
};

/** A stage on a world whose mesh delivers at once, and the app's side of it. */
async function staged(
  show = SHOW,
): Promise<{ stage: Stage; world: SimulatedWorld; app: ListeningApp }> {
  const world = new SimulatedWorld({
    secret: SECRET,
    members: show.members.map((member) => member.alias),
    nodeName: show.node,
    later: (task) => {
      task();
    },
    backOnline: () => undefined,
  });
  const app = new ListeningApp(world, SECRET);
  await app.start();
  const stage = new Stage({ show, world, viewer: VIEWER, streets: STREETS, now: () => NOW });
  return { stage, world, app };
}

const ofType = <T extends TeselEvent['type']>(events: readonly TeselEvent[], type: T) =>
  events.filter((event): event is Extract<TeselEvent, { type: T }> => event.type === type);

describe('the stage of a show', () => {
  it('has everyone join the group and say who they are and where, as it opens', async () => {
    const { stage, world, app } = await staged();
    await stage.open(1);
    // The network stays up until the moment begins, so the app reads everything first.
    expect(world.networkUp).toBe(true);
    expect(ofType(app.byRelay, 'member-info').map((info) => [info.alias, info.role])).toEqual([
      ['Marta', 'coordinator'],
      ['Jordi', 'member'],
    ]);
    expect(ofType(app.byRelay, 'member-state').map((state) => state.profile)).toEqual([
      'police',
      'volunteer',
    ]);
    expect(ofType(app.byRelay, 'position')).toHaveLength(4);
    stage.begin();
    expect(world.networkUp).toBe(false);
  });

  it('does what a moment says when it says, and puts places on the street', async () => {
    const { stage, app } = await staged();
    await stage.open(0);
    stage.begin();
    await stage.tick(1);
    expect(ofType(app.byRelay, 'task')).toEqual([]);
    await stage.tick(2);
    const [task] = ofType(app.byRelay, 'task');
    expect(task).toMatchObject({ text: 'Cortar el paso', status: 'open' });
    const place = task?.place?.kind === 'point' ? task.place.at : CORNER;
    expect(distanceMeters(place, at(150, 200))).toBeLessThan(1);
    expect(stage.momentOver).toBe(false);
  });

  it('walks members along the streets, and reports where they are as they go', async () => {
    const { stage, app } = await staged();
    await stage.open(0);
    stage.begin();
    // Jordi sets off at 4 s, at 10 m/s: 200 m round the block, never across it. After 12 s he
    // has turned the corner, 20 m up the next street.
    for (let second = 0; second < 16; second += 1) await stage.tick(1);
    const jordi = ofType(app.byRelay, 'position').filter((position) => position.speed === 10);
    expect(jordi.length).toBeGreaterThan(1);
    for (const position of jordi) {
      expect(distanceMeters(STREETS?.snap(position) ?? CORNER, position)).toBeLessThan(0.5);
    }
    expect(distanceMeters(stage.whereIs('Jordi'), at(0, 0))).toBeCloseTo(Math.hypot(100, 20), 0);
    for (let second = 0; second < 12; second += 1) await stage.tick(1);
    expect(distanceMeters(stage.whereIs('Jordi'), at(100, 100))).toBeLessThan(0.5);
  });

  it('holds everything while it is paused', async () => {
    const { stage, app } = await staged();
    await stage.open(0);
    stage.begin();
    stage.playing = false;
    await stage.tick(30);
    expect(ofType(app.byRelay, 'task')).toEqual([]);
    stage.playing = true;
    await stage.tick(3);
    expect(ofType(app.byRelay, 'task')).toHaveLength(1);
  });

  it('moves on when told: what was left happens at once, and the network goes if the next moment has none', async () => {
    const { stage, world, app } = await staged();
    await stage.open(0);
    stage.begin();
    await stage.tick(3);
    await stage.next();
    expect(stage.moment).toBe(1);
    expect(ofType(app.byRelay, 'task').map((task) => task.status)).toEqual(['open', 'done']);
    expect(distanceMeters(stage.whereIs('Jordi'), at(100, 100))).toBeLessThan(0.5);
    expect(world.networkUp).toBe(false);
    await stage.tick(2);
    // By the mesh now, and the SOS from where Jordi is.
    expect(ofType(app.byMesh, 'chat').map((chat) => chat.text)).toEqual(['Seguimos por la malla']);
    const [call] = ofType(app.byMesh, 'sos');
    expect(distanceMeters(call ?? CORNER, at(100, 100))).toBeLessThan(0.5);
    // There is no moment after the last: it stays there.
    await stage.next();
    expect(stage.moment).toBe(1);
  });

  it('plays the moments before the one it opens at as past', async () => {
    const { stage, app } = await staged();
    await stage.open(1);
    expect(stage.moment).toBe(1);
    const tasks = ofType(app.byRelay, 'task');
    expect(tasks.map((task) => task.status)).toEqual(['open', 'done']);
    // The moment lasted 40 s and ended half a minute ago.
    expect(tasks.map((task) => task.time - NOW)).toEqual([-68, -30]);
    expect(app.byRelay.every((event) => event.time <= NOW)).toBe(true);
  });

  it('stamps what happens at once a second apart, so that its order is kept', async () => {
    const { stage, app } = await staged();
    await stage.open(0);
    stage.begin();
    await stage.next();
    expect(ofType(app.byRelay, 'task').map((task) => task.time - NOW)).toEqual([0, 1]);
  });

  it('answers the viewer: everyone a roll call, the nearest an SOS', async () => {
    const { stage, world, app } = await staged();
    answerTheViewer(SHOW, world, stage);
    await stage.open(0);
    stage.begin();
    const header = { origin: VIEWER, time: NOW };
    await app.send({ ...header, seq: 1, type: 'roll-call', text: '' }, 'relay');
    await app.send(
      { ...header, seq: 2, type: 'sos', kind: 'general', ...at(0, 0), accuracy: 5, text: '' },
      'relay',
    );
    await stage.tick(10);
    const acks = ofType(app.byRelay, 'ack');
    expect(acks.filter((ack) => ack.target.seq === 1).map((ack) => ack.origin)).toEqual(
      SHOW.members.map((member) => world.identityOf(member.alias).nodeId),
    );
    expect(acks.filter((ack) => ack.target.seq === 2)).toHaveLength(1);
  });
});
