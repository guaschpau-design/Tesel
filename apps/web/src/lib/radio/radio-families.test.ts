import { MESHCORE_SERVICE } from '@tesel/meshcore/service';
import { MESHTASTIC_SERVICE } from '@tesel/meshtastic/service';
import { BleHold, type BleDevice, type PickerLists } from '@tesel/radio';
import { describe, expect, it } from 'vitest';

import { radioPicker } from './radio-families.ts';

type Service = typeof MESHCORE_SERVICE | typeof MESHTASTIC_SERVICE;

const device: BleDevice = { addEventListener: () => undefined };

/** A picker that records the order of each search and closes the lists of `closing`. */
function picking(picked: Service, closing: readonly Service[] = []) {
  const orders: (readonly Service[])[] = [];
  const pick = (services: readonly Service[], lists?: PickerLists<Service>) => {
    orders.push(services);
    for (const kind of closing) lists?.closed?.(kind);
    return Promise.resolve({ hold: new BleHold(device), service: picked });
  };
  return { orders, pick };
}

describe('the picker of radios on an iPhone', () => {
  it('lists the kind picked last first, and one closed without a pick after the others', async () => {
    const first = picking(MESHTASTIC_SERVICE, [MESHCORE_SERVICE]);
    const link = radioPicker(true, first.pick);
    expect((await link()).family).toBe('meshtastic');
    await link();
    expect(first.orders).toEqual([
      [MESHCORE_SERVICE, MESHTASTIC_SERVICE],
      [MESHTASTIC_SERVICE, MESHCORE_SERVICE],
    ]);
  });
});
