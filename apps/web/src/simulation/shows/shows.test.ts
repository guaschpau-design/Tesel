import { deriveGroupKeys, encodeEvent, sealRadioFrame, type NodeId } from '@tesel/protocol';
import { describe, expect, it } from 'vitest';

import { Stage } from '../stage.ts';
import { ListeningApp } from '../world/listening-app.ts';
import { SimulatedWorld } from '../world/world.ts';
import { SHOWS } from './index.ts';

const SECRET = new Uint8Array(16).fill(7);

describe('bundled shows', () => {
  it('play to their end in every language, with nothing the mesh cannot carry', async () => {
    for (const show of [...SHOWS.values()].flatMap((make) => [make('es'), make('en')])) {
      const world = new SimulatedWorld({
        secret: SECRET,
        members: show.members.map((member) => member.alias),
        nodeName: show.node,
        later: () => undefined,
        backOnline: () => undefined,
      });
      const app = new ListeningApp(world, SECRET);
      await app.start();
      const stage = new Stage({
        show,
        world,
        viewer: 'a1a1a1a1' as NodeId,
        streets: null,
        now: () => 1_800_000_000,
      });
      // Opened at its last moment, a show plays every step of the ones before it.
      await stage.open(show.moments.length - 1);
      stage.begin();
      await stage.tick(3600);
      expect(stage.momentOver).toBe(true);
      world.networkUp = true;
      await app.join();
      const keys = deriveGroupKeys(SECRET);
      for (const event of app.byRelay) {
        const bytes = encodeEvent(event);
        expect(bytes.ok && sealRadioFrame(keys, bytes.value)).not.toBeNull();
      }
      expect(app.byRelay.filter((event) => event.type === 'task').length).toBeGreaterThan(0);
    }
  });

  it('caption every moment in a sentence that fits a line or two on a screen', () => {
    for (const show of [...SHOWS.values()].flatMap((make) => [make('es'), make('en')])) {
      for (const moment of show.moments) {
        expect(moment.title.length).toBeLessThanOrEqual(14);
        expect(moment.caption.length).toBeLessThanOrEqual(90);
      }
    }
  });
});
