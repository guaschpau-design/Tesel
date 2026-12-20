// Keeps the features of an archive too big for memory on disk until they are cut into tiles
// (ADR-0170): a file for each block of the map at BLOCK_ZOOM, each feature in the file of every
// block it reaches, one JSON line each. The archive is then cut one block at a time, each read
// again for each zoom, so that only one block's features are in memory at once. The landmarks of
// Spain did not fit in a build's memory otherwise.

import { appendFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

import type { Feature } from 'geojson';

import {
  BLOCK_ZOOM,
  reachedTiles,
  writeBlocksArchive,
  type ArchiveInfo,
  type Block,
  type LayerInfo,
} from './geojson-archive.ts';

/** Lines held before they are written out: a few megabytes, whichever blocks they go to. */
const FLUSH_CHARACTERS = 8_000_000;

/** Features kept on disk by block, in a folder of their own. */
export class FeatureSpool {
  readonly #dir: string;
  /** Each block's column and row, by tile ID. */
  readonly #blocks = new Map<number, [number, number]>();
  /** Lines not yet written, by block. */
  readonly #pending = new Map<number, string[]>();
  #pendingCharacters = 0;
  #count = 0;

  /** Starts a spool in a new folder inside `parent`, which `remove` takes away. */
  constructor(parent: string) {
    this.#dir = mkdtempSync(join(parent, '.blocks-'));
  }

  /** How many features were added. */
  get count(): number {
    return this.#count;
  }

  add(layer: string, feature: Feature): void {
    const reached = new Map<number, [number, number]>();
    reachedTiles(feature, BLOCK_ZOOM, reached);
    const line = `${JSON.stringify([layer, feature])}\n`;
    for (const [id, place] of reached) {
      this.#blocks.set(id, place);
      const pending = this.#pending.get(id) ?? [];
      pending.push(line);
      this.#pending.set(id, pending);
      this.#pendingCharacters += line.length;
    }
    this.#count += 1;
    if (this.#pendingCharacters >= FLUSH_CHARACTERS) this.flush();
  }

  /** Writes the lines held to their blocks' files. */
  flush(): void {
    for (const [id, lines] of this.#pending) appendFileSync(this.#file(id), lines.join(''));
    this.#pending.clear();
    this.#pendingCharacters = 0;
  }

  /** The blocks, in the order of their tile IDs, each with its features of the layers `shown`. */
  *blocks(shown: ReadonlySet<string>): Generator<Block> {
    this.flush();
    for (const [id, [x, y]] of [...this.#blocks].sort(([a], [b]) => a - b)) {
      const features = new Map<string, Feature[]>();
      for (const line of readFileSync(this.#file(id), 'utf8').split('\n')) {
        if (line === '') continue;
        const [layer, feature] = JSON.parse(line) as [string, Feature];
        if (!shown.has(layer)) continue;
        const ofLayer = features.get(layer) ?? [];
        ofLayer.push(feature);
        features.set(layer, ofLayer);
      }
      if (features.size > 0) yield { x, y, features };
    }
  }

  remove(): void {
    rmSync(this.#dir, { recursive: true, force: true });
  }

  #file(id: number): string {
    return join(this.#dir, `${String(id)}.ndjson`);
  }
}

/**
 * Writes the features of `spool` to `path` as the layers say; resolves to how many tiles hold
 * some feature. Every layer is cut from blocks at BLOCK_ZOOM, so none may start below it.
 */
export async function writeSpooledArchive(
  path: string,
  layers: readonly LayerInfo[],
  spool: FeatureSpool,
  info: ArchiveInfo,
): Promise<number> {
  if (layers.some((layer) => layer.minZoom < BLOCK_ZOOM)) {
    throw new Error(`A spooled archive's layers start at zoom ${String(BLOCK_ZOOM)} or above`);
  }
  return writeBlocksArchive(path, layers, info, (_z, shown) => spool.blocks(shown));
}
