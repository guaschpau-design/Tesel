// Sets a show up for the app to be mounted on (Simulator.svelte): the device as that of whoever
// coordinates the show's group, the simulated world in place of the real one, the streets of the
// place, and the stage, opened at the moment asked for.

import { basemapUrl, defaultServerUrl } from '../lib/config.ts';
import type { Locale } from '../lib/i18n/index.ts';
import { findTile, tileArchives } from '../lib/map/tiles/protocol.ts';
import { openTileStore } from '../lib/map/tiles/store.ts';
import { standIn, type StandInWorld } from '../lib/stand-in.ts';
import { answerTheViewer } from './answers.ts';
import { prepareDevice, SIMULATION_DATABASE } from './device.ts';
import type { Show } from './show.ts';
import { Stage } from './stage.ts';
import { streetsAround, type BasemapTile } from './streets.ts';
import { SimulatedGps } from './world/gps.ts';
import { SimulatedWorld } from './world/world.ts';

/** How long the streets may take to read: past this, on a slow network, the show goes without. */
const STREETS_WAIT_MS = 8000;

export interface RunningShow {
  readonly world: SimulatedWorld;
  readonly stage: Stage;
  /** What the app is mounted on. */
  readonly standIn: StandInWorld;
}

/** Everything a show needs before the app is mounted, opened at moment `start`. */
export async function setUp(show: Show, locale: Locale, start: number): Promise<RunningShow> {
  // The group names a server, as every group of a Tesel server does; the world's stands in for it.
  const server = defaultServerUrl() ?? new URL('/', window.location.href).href;
  const { identity, group } = await prepareDevice(show, locale, server);
  standIn(navigator, 'geolocation', new SimulatedGps(show.viewer.at));
  const world = new SimulatedWorld({
    secret: group.secret,
    members: show.members.map((member) => member.alias),
    nodeName: show.node,
  });
  const stage = new Stage({
    show,
    world,
    viewer: identity.nodeId,
    streets: await within(streetsAround(show.viewer.at, show.reach, await basemapTiles())),
    now: () => Date.now() / 1000,
  });
  answerTheViewer(show, world, stage);
  await stage.open(start);
  return {
    world,
    stage,
    standIn: {
      database: SIMULATION_DATABASE,
      relaySocket: world.relay.socket,
      radioLink: () => Promise.resolve(world.radio),
    },
  };
}

/** The base map's tiles as the map itself reads them: downloaded ones first, then the network. */
async function basemapTiles(): Promise<BasemapTile> {
  const store = await openTileStore();
  const archives = tileArchives({
    basemap: basemapUrl(),
    buildings: null,
    'aid-points': null,
    landmarks: null,
  });
  return (tile) => findTile('basemap', tile, store, archives);
}

/** What `reading` gives, or null if it takes too long. */
function within<T>(reading: Promise<T>): Promise<T | null> {
  return Promise.race([
    reading,
    new Promise<null>((resolve) => {
      setTimeout(() => {
        resolve(null);
      }, STREETS_WAIT_MS);
    }),
  ]);
}
