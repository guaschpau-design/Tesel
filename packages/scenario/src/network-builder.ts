// Puts a walk network together (walkways.ts) from the segments of a map's lines: points that touch
// become one, lines that cross are joined where they do, lines that stop just short of another
// are joined to it, and only the largest part that holds together is kept.

import { crossing, nearestOnSegment, SegmentGrid, type Plane } from './plane.ts';

/** A stretch of street between two nodes, by their indices, and its length in metres. */
export interface Edge {
  readonly a: number;
  readonly b: number;
  readonly length: number;
}

/** Points of two lines this close are one: the same corner, drawn in two tiles of the map. */
const JOIN_M = 1.5;
/**
 * A line that ends this close to another, without sharing a point with it, meets it there: a
 * street cut at a tile's edge, or a side street drawn up to the kerb of a main one.
 */
const SPLICE_M = 4;

/** Joins the points of lines that touch, then keeps the network's largest part. */
export class NetworkBuilder {
  readonly #nodes: Plane[] = [];
  /** Removed edges are left as null, so the indices of the others hold while splicing. */
  readonly #edges: (Edge | null)[] = [];
  /** Nodes by the cell of a grid `JOIN_M` wide they fall in, to find a point's twin quickly. */
  readonly #cells = new Map<string, number[]>();
  /** Edges by where they are, to find those a loose end comes close to. */
  readonly #grid = new SegmentGrid();

  addSegment(from: Plane, to: Plane): void {
    this.#addEdge(this.#nodeAt(from), this.#nodeAt(to));
  }

  /**
   * Joins the lines that cross without sharing a point where they do: a map made for looking at
   * drops the point of a junction on a straight street. A bridge is joined to the street under it
   * too, which the kilometre or two of a staged operation can live with.
   */
  joinCrossings(): void {
    /** The nodes each edge must pass through, with how far along it each is. */
    const splits = new Map<number, { along: number; node: number }[]>();
    const split = (edge: number, along: number, at: Plane) => {
      // At an end, the edge passes through it already.
      if (along <= 0 || along >= 1) return;
      splits.set(edge, [...(splits.get(edge) ?? []), { along, node: this.#nodeAt(at) }]);
    };
    this.#edges.forEach((edge, index) => {
      if (edge === null) return;
      const [a, b] = [this.#node(edge.a), this.#node(edge.b)];
      const middle = { east: (a.east + b.east) / 2, north: (a.north + b.north) / 2 };
      for (const other of new Set(this.#grid.near(middle, edge.length / 2))) {
        const crossed = this.#edges[other];
        // Each pair once, and never two edges that already share an end.
        if (other <= index || crossed === null || crossed === undefined) continue;
        if ([crossed.a, crossed.b].some((end) => end === edge.a || end === edge.b)) continue;
        const meeting = crossing(a, b, this.#node(crossed.a), this.#node(crossed.b));
        if (meeting === null) continue;
        split(index, meeting.t, meeting.at);
        split(other, meeting.u, meeting.at);
      }
    });
    for (const [index, through] of splits) {
      const edge = this.#edges[index];
      if (edge === null || edge === undefined) continue;
      this.#edges[index] = null;
      const nodes = through.sort((one, two) => one.along - two.along).map(({ node }) => node);
      [edge.a, ...nodes].forEach((node, place, all) => {
        this.#addEdge(node, all[place + 1] ?? edge.b);
      });
    }
  }

  /** Joins every line that ends close to another to that other, where it passes. */
  spliceLooseEnds(): void {
    const degree = this.#nodes.map(() => 0);
    for (const edge of this.#edges) {
      if (edge === null) continue;
      degree[edge.a] = (degree[edge.a] ?? 0) + 1;
      degree[edge.b] = (degree[edge.b] ?? 0) + 1;
    }
    degree.forEach((count, end) => {
      if (count !== 1) return;
      const point = this.#nodes[end];
      if (point === undefined) return;
      let best: { index: number; at: Plane; meters: number } | null = null;
      for (const index of this.#grid.near(point, SPLICE_M)) {
        const edge = this.#edges[index];
        if (edge === null || edge === undefined || edge.a === end || edge.b === end) continue;
        const [a, b] = [this.#nodes[edge.a], this.#nodes[edge.b]];
        if (a === undefined || b === undefined) continue;
        const near = nearestOnSegment(point, a, b);
        if (near.meters <= SPLICE_M && (best === null || near.meters < best.meters))
          best = { index, at: near.at, meters: near.meters };
      }
      if (best === null) return;
      const { index, at } = best;
      const edge = this.#edges[index];
      if (edge === null || edge === undefined) return;
      const middle = this.#nodeAt(at);
      this.#edges[index] = null;
      this.#addEdge(edge.a, middle);
      this.#addEdge(middle, edge.b);
      this.#addEdge(end, middle);
    });
  }

  /** The largest set of nodes joined to one another, renumbered, with the edges between them. */
  largestPart(): { nodes: Plane[]; edges: Edge[] } {
    const edges = this.#edges.filter((edge): edge is Edge => edge !== null);
    const neighbours: number[][] = this.#nodes.map(() => []);
    for (const edge of edges) {
      neighbours[edge.a]?.push(edge.b);
      neighbours[edge.b]?.push(edge.a);
    }
    const part = this.#nodes.map(() => -1);
    const sizes: number[] = [];
    this.#nodes.forEach((_, start) => {
      if (part[start] !== -1 || (neighbours[start]?.length ?? 0) === 0) return;
      const label = sizes.length;
      sizes.push(0);
      const stack = [start];
      part[start] = label;
      for (let node = stack.pop(); node !== undefined; node = stack.pop()) {
        sizes[label] = (sizes[label] ?? 0) + 1;
        for (const next of neighbours[node] ?? []) {
          if (part[next] !== -1) continue;
          part[next] = label;
          stack.push(next);
        }
      }
    });
    const largest = sizes.reduce(
      (best, size, label) => (size > (sizes[best] ?? 0) ? label : best),
      0,
    );
    const renumbered = this.#nodes.map(() => -1);
    const nodes: Plane[] = [];
    this.#nodes.forEach((node, index) => {
      if (part[index] !== largest) return;
      renumbered[index] = nodes.length;
      nodes.push(node);
    });
    return {
      nodes,
      edges: edges
        .filter((edge) => part[edge.a] === largest)
        .map((edge) => ({ ...edge, a: renumbered[edge.a] ?? -1, b: renumbered[edge.b] ?? -1 })),
    };
  }

  #node(index: number): Plane {
    const node = this.#nodes[index];
    if (node === undefined) throw new Error(`no node ${String(index)}`);
    return node;
  }

  #addEdge(a: number, b: number): void {
    const [from, to] = [this.#nodes[a], this.#nodes[b]];
    if (a === b || from === undefined || to === undefined) return;
    this.#grid.add(this.#edges.length, from, to);
    this.#edges.push({ a, b, length: Math.hypot(to.east - from.east, to.north - from.north) });
  }

  /** The node at a point: one already within `JOIN_M`, or a new one. */
  #nodeAt(point: Plane): number {
    const column = Math.floor(point.east / JOIN_M);
    const row = Math.floor(point.north / JOIN_M);
    for (let dc = -1; dc <= 1; dc += 1) {
      for (let dr = -1; dr <= 1; dr += 1) {
        for (const index of this.#cells.get(`${String(column + dc)},${String(row + dr)}`) ?? []) {
          const node = this.#nodes[index];
          if (node && Math.hypot(node.east - point.east, node.north - point.north) <= JOIN_M)
            return index;
        }
      }
    }
    const index = this.#nodes.length;
    this.#nodes.push(point);
    const key = `${String(column)},${String(row)}`;
    this.#cells.set(key, [...(this.#cells.get(key) ?? []), index]);
    return index;
  }
}
