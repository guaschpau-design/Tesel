import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { Feature } from 'geojson';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { FeatureSpool, writeSpooledArchive } from './feature-spool.ts';
import { writeLayersArchive, type ArchiveInfo, type LayerInfo } from './geojson-archive.ts';

let dir = '';
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'feature-spool-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const POWER: LayerInfo = { name: 'power', minZoom: 10, maxZoom: 12, fields: { voltage: 'Number' } };
const PEAK: LayerInfo = { name: 'peak', minZoom: 11, maxZoom: 12, fields: { name: 'String' } };
const INFO: ArchiveInfo = { bounds: [-1, 38, 1, 40], metadata: { name: 'test' } };

// A line crossing blocks of the map at zoom 8, and peaks in two of them.
const LINE: Feature = {
  type: 'Feature',
  geometry: {
    type: 'LineString',
    coordinates: [
      [-0.9, 38.2],
      [0.2, 39.1],
      [0.9, 39.8],
    ],
  },
  properties: { voltage: 400 },
};
const PEAKS: Feature[] = [
  [-0.6, 38.5],
  [0.7, 39.6],
].map((coordinates, index) => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates },
  properties: { name: `Pico ${String(index)}` },
}));

describe('features spooled to disk', () => {
  it('make the same archive as features in memory, and leave no files behind', async () => {
    const inMemory = join(dir, 'memory.pmtiles');
    await writeLayersArchive(
      inMemory,
      [
        { ...POWER, features: { type: 'FeatureCollection', features: [LINE] } },
        { ...PEAK, features: { type: 'FeatureCollection', features: PEAKS } },
      ],
      INFO,
    );
    const spooled = join(dir, 'spooled.pmtiles');
    const spool = new FeatureSpool(dir);
    spool.add('power', LINE);
    for (const peak of PEAKS) spool.add('peak', peak);
    const tiles = await writeSpooledArchive(spooled, [POWER, PEAK], spool, INFO);
    spool.remove();

    expect(tiles).toBeGreaterThan(3);
    expect(await readFile(spooled)).toEqual(await readFile(inMemory));
    expect((await readdir(dir)).sort()).toEqual(['memory.pmtiles', 'spooled.pmtiles']);
  });

  it('takes no layer drawn below the zoom of its blocks', async () => {
    const spool = new FeatureSpool(dir);
    const low: LayerInfo = { name: 'peak', minZoom: 5, maxZoom: 12, fields: {} };
    await expect(writeSpooledArchive(join(dir, 'x.pmtiles'), [low], spool, INFO)).rejects.toThrow(
      /zoom 8/u,
    );
    spool.remove();
  });
});
