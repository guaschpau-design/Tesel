// The device the simulator shows: the app's own database, one apart from the device's real one,
// emptied and filled as that of someone who already coordinates the show's group, with the app
// set for a presentation. The app is then mounted on it (main.ts) and finds itself there.

import { startGroup } from '../lib/groups/membership.ts';
import type { StoredGroup } from '../lib/groups/group.ts';
import type { Locale } from '../lib/i18n/index.ts';
import { createLocalIdentity, type LocalIdentity } from '../lib/identity/identity.ts';
import { saveIdentity } from '../lib/identity/identity-store.ts';
import { loadPreferences } from '../lib/settings/preferences.ts';
import { openAppDb } from '../lib/storage/app-db.ts';
import type { Show } from './show.ts';

/** The simulator's database: nothing of it touches the groups of a device that also uses Tesel. */
export const SIMULATION_DATABASE = 'tesel-simulation';

export interface SimulatedDevice {
  readonly identity: LocalIdentity;
  readonly group: StoredGroup;
}

/**
 * Starts the device over as the coordinator of the show's group, on `server`, sharing its
 * position, with the interface in `locale` and the urban map with its flood zones.
 */
export async function prepareDevice(
  show: Show,
  locale: Locale,
  server: string,
): Promise<SimulatedDevice> {
  const db = await openAppDb(SIMULATION_DATABASE);
  try {
    for (const store of db.objectStoreNames) await db.clear(store);
    const identity = createLocalIdentity(show.viewer.alias, Date.now());
    await saveIdentity(db, identity);
    const group = await startGroup(db, show.group, server, Date.now());
    const preferences = await loadPreferences(db);
    await preferences.language.set(locale);
    await preferences.positionMode.set('sharing');
    await preferences.baseMap.set('urban');
    await preferences.floods.set(true);
    // A presentation is looked at, not carried: the screen stays on, and the page as it is.
    await preferences.energySaving.set(false);
    await preferences.keepScreenOn.set(true);
    await preferences.fullscreen.set(false);
    return { identity, group };
  } finally {
    db.close();
  }
}
