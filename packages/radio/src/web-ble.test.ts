import { afterEach, describe, expect, it, vi } from 'vitest';

import { RadioError } from './radio-link.ts';
import { BleHold, pickRadio, type BleDevice } from './web-ble.ts';

/** A device whose Bluetooth connection counts how often it is let go. */
function device(): BleDevice & { disconnects: number } {
  const fake = {
    disconnects: 0,
    gatt: {
      connect: () =>
        Promise.resolve({ getPrimaryService: () => Promise.reject(new Error('none')) }),
      disconnect: () => {
        fake.disconnects++;
      },
    },
    addEventListener: () => undefined,
  };
  return fake;
}

describe('a hold on a radio’s Bluetooth connection', () => {
  it('lets an old link that closes late leave the connection of a newer link to the same radio', () => {
    const radio = device();
    const old = new BleHold(radio);
    const picked = new BleHold(radio);
    old.disconnect();
    expect(radio.disconnects).toBe(0);
    picked.disconnect();
    expect(radio.disconnects).toBe(1);
  });

  it('holds each radio on its own', () => {
    const first = device();
    const second = device();
    const held = new BleHold(first);
    new BleHold(second).disconnect();
    held.disconnect();
    expect([first.disconnects, second.disconnects]).toEqual([1, 1]);
  });
});

describe('the picker of radios', () => {
  const A = 'service-a';
  const B = 'service-b';
  const closedList = () => Promise.reject(new DOMException('closed', 'NotFoundError'));

  /** A browser whose lists answer in turn, and a radio that offers service B. */
  function browser(...answers: (() => Promise<BleDevice>)[]) {
    const radio: BleDevice = {
      gatt: {
        connect: () =>
          Promise.resolve({
            getPrimaryService: (uuid: string) =>
              uuid === B
                ? Promise.resolve({ getCharacteristic: () => Promise.reject(new Error('none')) })
                : Promise.reject(new Error('none')),
          }),
        disconnect: () => undefined,
      },
      addEventListener: () => undefined,
    };
    const requestDevice = vi.fn(() => (answers.shift() ?? (() => Promise.resolve(radio)))());
    vi.stubGlobal('navigator', { bluetooth: { requestDevice } });
    return requestDevice;
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists every kind at once, where the browser can', async () => {
    const requestDevice = browser();
    const { service } = await pickRadio([A, B]);
    expect(service).toBe(B);
    expect(requestDevice).toHaveBeenCalledWith({ filters: [{ services: [A] }, { services: [B] }] });
  });

  it('lists one kind at a time, the next when a list is closed without a pick', async () => {
    const requestDevice = browser(closedList);
    const closed: string[] = [];
    const { service } = await pickRadio([A, B], {
      onePerKind: true,
      closed: (kind) => closed.push(kind),
    });
    expect(service).toBe(B);
    expect(requestDevice.mock.calls).toEqual([
      [{ filters: [{ services: [A] }] }],
      [{ filters: [{ services: [B] }] }],
    ]);
    expect(closed).toEqual([A]);
  });

  it('is closed once the last list is, and wants a tap for a list it may not open', async () => {
    browser(closedList, closedList);
    await expect(pickRadio([A, B], { onePerKind: true })).rejects.toMatchObject({
      name: 'NotFoundError',
    });
    browser(closedList, () => Promise.reject(new DOMException('no gesture', 'SecurityError')));
    const refused = pickRadio([A, B], { onePerKind: true });
    await expect(refused).rejects.toBeInstanceOf(RadioError);
    await expect(refused).rejects.toMatchObject({ code: 'needs-tap' });
  });
});
