import { afterEach, describe, expect, it, vi } from 'vitest';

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

  /** A browser whose picker gives a radio that offers service B. */
  function browser() {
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
    const requestDevice = vi.fn(() => Promise.resolve(radio));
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

  it('lists every device nearby, where the browser asks for it, and tells one that is no radio', async () => {
    const requestDevice = browser();
    const { service } = await pickRadio([A, B], true);
    expect(service).toBe(B);
    expect(requestDevice).toHaveBeenCalledWith({
      acceptAllDevices: true,
      optionalServices: [A, B],
    });
    browser();
    await expect(pickRadio([A], true)).rejects.toMatchObject({ code: 'not-a-radio' });
  });
});
