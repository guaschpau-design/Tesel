import { readFileSync } from 'node:fs';

import { distanceMeters, offsetMeters, pathMeters } from '@tesel/core';
import { PMTiles, type RangeResponse, type Source } from 'pmtiles';
import { describe, expect, it } from 'vitest';

import { streetsAround } from './streets.ts';

/** The end-to-end tests' synthetic base map: streets every 100 m round Valencia's centre. */
const FIXTURE = readFileSync(new URL('../../e2e/fixtures/test-basemap.pmtiles', import.meta.url));
const CENTRE = { lat: 39.4699, lon: -0.3763 };

/** The fixture as an archive, read from memory. */
class Bytes implements Source {
  getKey(): string {
    return 'test-basemap';
  }

  getBytes(offset: number, length: number): Promise<RangeResponse> {
    const slice = FIXTURE.subarray(offset, offset + length);
    return Promise.resolve({
      data: slice.buffer.slice(slice.byteOffset, slice.byteOffset + slice.byteLength),
    });
  }
}

const archive = new PMTiles(new Bytes());
const tileOf = async ({ z, x, y }: { z: number; x: number; y: number }) =>
  (await archive.getZxy(z, x, y))?.data;

describe('the streets round a place on the base map', () => {
  it('joins them into a network that leads round the blocks', async () => {
    const streets = await streetsAround(CENTRE, 400, tileOf);
    // The streets meet every 100 m: a point in the middle of a block is 50 m from the nearest.
    // This block is south-east of the centre, away from the footpath that crosses the others.
    const inABlock = offsetMeters(CENTRE, -50, 150);
    expect(distanceMeters(streets?.snap(inABlock) ?? inABlock, inABlock)).toBeCloseTo(50, 0);
    // Between opposite corners of that block: 200 m round it, not 141 m across.
    const way = streets?.way(offsetMeters(CENTRE, 0, 100), offsetMeters(CENTRE, -100, 200));
    expect(pathMeters(way ?? [])).toBeCloseTo(200, -1);
  });

  it('leaves out the motorway', async () => {
    const streets = await streetsAround(CENTRE, 600, tileOf);
    // The motorway runs east–west 350 m north of the centre, half-way between two streets.
    const onIt = offsetMeters(CENTRE, 350, 30);
    expect(distanceMeters(streets?.snap(onIt) ?? onIt, onIt)).toBeGreaterThan(25);
  });

  it('has no network where no tile can be had', async () => {
    expect(await streetsAround(CENTRE, 400, () => Promise.resolve(undefined))).toBeNull();
  });
});
