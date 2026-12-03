// The kinds of LoRa radio Tesel speaks, and making the link to the one the user picks (ADR-0098).
// The picker lists radios of every kind; the radio's Bluetooth service says which it is, and only
// that kind's code is loaded, then (ADR-0053). On an iPhone or an iPad, Bluefy lists only the
// first kind it is asked for, so the picker shows one kind at a time: the next when the user
// closes a list without a pick, the kind picked last first (ADR-0168).

import { MESHCORE_SERVICE } from '@tesel/meshcore/service';
import { MESHTASTIC_SERVICE } from '@tesel/meshtastic/service';
import { pickRadio, type BleHold, type RadioLink } from '@tesel/radio';

import { APPLE_HANDHELD } from '../platform.ts';

type KindService = typeof MESHCORE_SERVICE | typeof MESHTASTIC_SERVICE;

/**
 * Makes the link to the radio the user picks, each time it is called. With `onePerKind`, it
 * remembers the order to list the kinds in: the kind picked last first, and a kind whose list was
 * closed without a pick after the others, so a second tap, when the browser wants one, shows them.
 */
export function radioPicker(
  onePerKind = APPLE_HANDHELD,
  pick: typeof pickRadio<KindService> = pickRadio,
): () => Promise<RadioLink> {
  let order: readonly KindService[] = [MESHCORE_SERVICE, MESHTASTIC_SERVICE];
  const putLast = (kind: KindService) => [...order.filter((other) => other !== kind), kind];
  return async () => {
    const { hold, service } = await pick(order, {
      onePerKind,
      closed: (kind) => {
        order = putLast(kind);
      },
    });
    order = [service, ...order.filter((other) => other !== service)];
    return linkFor(service, hold);
  };
}

/** The link to a picked radio, by the kind its service says it is. */
async function linkFor(service: KindService, hold: BleHold): Promise<RadioLink> {
  switch (service) {
    case MESHCORE_SERVICE:
      return (await import('@tesel/meshcore')).linkTo(hold);
    case MESHTASTIC_SERVICE:
      return (await import('@tesel/meshtastic')).linkTo(hold);
  }
}
