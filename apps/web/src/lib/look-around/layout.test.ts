import type { NodeId } from '@tesel/protocol';
import { describe, expect, it } from 'vitest';

import { markSize, markText, placeMarks, type MarkSpot } from './layout.ts';
import type { LookItem } from './look-items.ts';

const at = { lat: 39.5, lon: -0.4 };
const AREA = { width: 412, top: 60 };

function member(key: string, sos = false): LookItem {
  return { kind: 'member', key, id: key as NodeId, label: key, at, time: 0, sos, stale: false };
}

function spot(item: LookItem, x: number, y: number, metres: number): MarkSpot {
  return { key: item.key, item, metres, label: markText(item, `${String(metres)} m`), x, y };
}

describe('placeMarks', () => {
  it('leaves marks that do not touch where they are', () => {
    const placed = placeMarks(
      [spot(member('a'), 100, 400, 50), spot(member('b'), 300, 400, 80)],
      AREA,
    );
    expect(placed['a']).toEqual({ x: 100, y: 400 });
    expect(placed['b']).toEqual({ x: 300, y: 400 });
  });

  it('lifts the farther of two marks on the same spot above the nearer', () => {
    const near = member('near');
    const placed = placeMarks(
      [spot(member('far'), 200, 400, 900), spot(near, 200, 400, 100)],
      AREA,
    );
    expect(placed['near']).toEqual({ x: 200, y: 400 });
    const { height } = markSize(near, markText(near, '100 m'));
    expect(placed['far']?.y).toBeLessThanOrEqual(400 - height);
  });

  it('keeps a call for help where it is, however far', () => {
    const placed = placeMarks(
      [spot(member('near'), 200, 400, 50), spot(member('calls', true), 200, 400, 900)],
      AREA,
    );
    expect(placed['calls']).toEqual({ x: 200, y: 400 });
    expect(placed['near']?.y).toBeLessThan(400);
  });

  it('pulls a mark at the edge back into the screen', () => {
    const item = member('Berta');
    const placed = placeMarks([spot(item, 405, 400, 886)], AREA);
    const { width } = markSize(item, markText(item, '886 m'));
    expect(placed['Berta']?.x).toBeLessThanOrEqual(AREA.width - width / 2);
  });

  it('leaves out a place with no room under the top bar, never a member', () => {
    const hospital: LookItem = {
      kind: 'service',
      key: 'hospital',
      label: 'Hospital',
      at,
      glyph: 'cross',
      tone: 'red',
    };
    const placed = placeMarks(
      [
        spot(member('a'), 200, 90, 50),
        spot(member('b'), 200, 90, 80),
        spot(hospital, 200, 90, 300),
      ],
      AREA,
    );
    expect(placed['a']).toBeDefined();
    expect(placed['b']).toBeDefined();
    expect(placed['hospital']).toBeUndefined();
  });
});
