import { EMPTY_STATE, offsetMeters } from '@tesel/core';
import type { NodeId } from '@tesel/protocol';
import { describe, expect, it } from 'vitest';

import {
  guideItem,
  initialsOf,
  memberItems,
  MOST_PLACES,
  nearestPlaces,
  type Place,
} from './look-items.ts';

const HERE = { lat: 39.47, lon: -0.38 };
const SELF = 'aaaaaaaa' as NodeId;
const ANA = 'bbbbbbbb' as NodeId;

describe('what the camera view shows', () => {
  it('shows every member who told where they are but this device', () => {
    const position = (time: number) =>
      ({ type: 'position', lat: 39.48, lon: -0.38, time, heading: null, speed: null }) as const;
    const state = {
      ...EMPTY_STATE,
      positions: new Map([
        [SELF, position(1000)],
        [ANA, position(100)],
      ]),
    } as unknown as typeof EMPTY_STATE;
    const items = memberItems(state, SELF, 1000);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: 'member', id: ANA, stale: true, sos: false });
  });

  it('shows where guidance leads next, until it is reached', () => {
    const [guide] = guideItem(HERE, { metres: 80, bearing: 90, arrived: false });
    expect(guide?.at.lon).toBeGreaterThan(HERE.lon);
    expect(guideItem(HERE, { metres: 5, bearing: 90, arrived: true })).toEqual([]);
    expect(guideItem(HERE, null)).toEqual([]);
  });

  it('shows only the nearest places that matter, within their reach', () => {
    const place = (key: string, metres: number, reach: number): Place => ({
      kind: 'service',
      key,
      label: key,
      at: offsetMeters(HERE, metres, 0),
      glyph: 'cross',
      tone: 'red',
      reach,
    });
    const places = [
      place('far hospital', 4000, 5000),
      place('defibrillator out of reach', 400, 300),
      place('near defibrillator', 100, 300),
      ...Array.from({ length: 6 }, (_, index) =>
        place(`station ${String(index)}`, 2000 + index * 400, 5000),
      ),
    ];
    const shown = nearestPlaces(places, HERE).map((item) => item.key);
    expect(shown).toHaveLength(MOST_PLACES);
    expect(shown[0]).toBe('near defibrillator');
    expect(shown).not.toContain('defibrillator out of reach');
    expect(shown).not.toContain('far hospital');
  });

  it('shows one of the places of one kind that make one site', () => {
    const tower = (key: string, metres: number): Place => ({
      kind: 'service',
      key,
      label: key,
      at: offsetMeters(HERE, metres, 0),
      glyph: 'cross',
      tone: 'red',
      reach: 5000,
    });
    const shown = nearestPlaces([tower('E', 420), tower('F', 380), tower('G', 350)], HERE);
    expect(shown.map((item) => item.key)).toEqual(['G']);
  });

  it("writes a member's initials", () => {
    expect(initialsOf('Ana Ferrer')).toBe('AF');
    expect(initialsOf('jordi')).toBe('J');
    expect(initialsOf('  ')).toBe('?');
  });
});
