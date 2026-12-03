// The kinds of LoRa radio Tesel speaks, and making the link to the one the user picks (ADR-0098).
// The picker lists radios of every kind; the radio's Bluetooth service says which it is, and only
// that kind's code is loaded, then (ADR-0053). On an iPhone or an iPad, Bluefy lists only the
// radios of the first kind it is asked for, so the picker lists every device nearby there and
// the one picked is checked once connected (ADR-0168).

import { MESHCORE_SERVICE } from '@tesel/meshcore/service';
import { MESHTASTIC_SERVICE } from '@tesel/meshtastic/service';
import { pickRadio, type RadioLink } from '@tesel/radio';

import { APPLE_HANDHELD } from '../platform.ts';

/** Asks the user to pick a radio of any kind, and makes the link for the kind it is. */
export async function pickedRadioLink(): Promise<RadioLink> {
  const { hold, service } = await pickRadio([MESHCORE_SERVICE, MESHTASTIC_SERVICE], APPLE_HANDHELD);
  switch (service) {
    case MESHCORE_SERVICE:
      return (await import('@tesel/meshcore')).linkTo(hold);
    case MESHTASTIC_SERVICE:
      return (await import('@tesel/meshtastic')).linkTo(hold);
  }
}
