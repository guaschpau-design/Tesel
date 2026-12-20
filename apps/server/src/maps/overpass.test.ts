import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  eachOverpassElement,
  elementsOf,
  overpassElements,
  quarters,
  saidInstead,
} from './overpass.ts';

const OUT_OF_MEMORY = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html><html><head><title>OSM3S Response</title></head><body>
<p>The data included in this document is from www.openstreetmap.org.</p>
<p><strong style="color:#FF0000">Error</strong>: runtime error: Query run out of memory using about 2048 MB of RAM.</p>
</body></html>`;

function node(id: number): string {
  return JSON.stringify({ elements: [{ type: 'node', id, lat: 39, lon: -1 }] });
}

describe('asking Overpass', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('tells what Overpass said instead of an answer', () => {
    expect(saidInstead(OUT_OF_MEMORY)).toBe(
      'Error : runtime error: Query run out of memory using about 2048 MB of RAM.',
    );
    expect(() => elementsOf(OUT_OF_MEMORY, '36,-9,39,-6')).toThrow(/out of memory/u);
  });

  it('takes an answer cut short for an error, not for all there is', () => {
    const cut = JSON.stringify({ elements: [], remark: 'runtime error: Query timed out' });
    expect(() => elementsOf(cut, '36,-9,39,-6')).toThrow(/timed out/u);
    expect(elementsOf(node(7), '36,-9,39,-6')).toHaveLength(1);
  });

  it('splits a cell in four quarters that cover it', () => {
    expect(quarters([0, 0, 2, 2])).toEqual([
      [0, 0, 1, 1],
      [0, 1, 1, 2],
      [1, 0, 2, 1],
      [1, 1, 2, 2],
    ]);
  });

  it('asks again in quarters a cell Overpass cannot answer whole', async () => {
    vi.spyOn(process.stdout, 'write').mockReturnValue(true);
    const asked: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init: { body: URLSearchParams }) => {
        const area = init.body.get('data') ?? '';
        asked.push(area);
        const whole = area === '0.0000,0.0000,3.0000,3.0000';
        return Promise.resolve(new Response(whole ? OUT_OF_MEMORY : node(asked.length)));
      }),
    );
    const progress = vi.fn();
    const found = await overpassElements([0, 0, 3, 3], 'test', (cell) => cell, progress, 0);
    expect(found).toHaveLength(4);
    expect(asked.filter((area) => area === '0.0000,0.0000,3.0000,3.0000').length).toBeGreaterThan(
      1,
    );
    expect(asked).toContain('1.5000,1.5000,3.0000,3.0000');
    expect(progress).toHaveBeenLastCalledWith(1, 1, 4);
  });

  it('hands over an element on the edge of two cells once', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(node(7)))),
    );
    const taken: number[] = [];
    const count = await eachOverpassElement(
      [0, 0, 6, 3],
      'test',
      (cell) => cell,
      (element) => taken.push(element.id),
      () => undefined,
      0,
    );
    expect(taken).toEqual([7]);
    expect(count).toBe(1);
  });
});
