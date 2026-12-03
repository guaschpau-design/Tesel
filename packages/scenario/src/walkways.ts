// The streets and paths simulated members keep to, so that none of them walks through a building,
// across a river or along a motorway. Built from the lines a map gives (the base map's roads and
// paths), joined where they meet or cross, and searched for the shortest way between two points. Only its
// largest connected part is kept: every point of it can be reached from every other.
//
// Work is done on a plane fitted at the network's first point, in metres (plane.ts): exact enough
// for the kilometre or two around a staged operation.

import { eastNorthMeters, offsetMeters } from '@tesel/core';
import type { LatLon } from '@tesel/protocol';

import { MinQueue } from './min-queue.ts';
import { NetworkBuilder, type Edge } from './network-builder.ts';
import { nearestOnSegment, SegmentGrid, type Plane } from './plane.ts';

/** Where a point meets the network: on an edge, a fraction `along` it from its end `a`. */
interface Meeting {
  readonly edge: number;
  readonly along: number;
  readonly at: Plane;
}

export class WalkNetwork {
  readonly #origin: LatLon;
  readonly #nodes: readonly Plane[];
  readonly #edges: readonly Edge[];
  /** The edges at each node. */
  readonly #at: readonly (readonly number[])[];
  /** The edges by where they are, to find the one nearest to a point. */
  readonly #grid = new SegmentGrid();

  private constructor(origin: LatLon, nodes: readonly Plane[], edges: readonly Edge[]) {
    this.#origin = origin;
    this.#nodes = nodes;
    this.#edges = edges;
    const at: number[][] = nodes.map(() => []);
    edges.forEach((edge, index) => {
      at[edge.a]?.push(index);
      at[edge.b]?.push(index);
      this.#grid.add(index, this.#node(edge.a), this.#node(edge.b));
    });
    this.#at = at;
  }

  /** The network the lines make; null if they make none, as where the map has no streets. */
  static from(lines: readonly (readonly LatLon[])[]): WalkNetwork | null {
    const origin = lines.find((line) => line.length > 1)?.[0];
    if (origin === undefined) return null;
    const builder = new NetworkBuilder();
    for (const line of lines) {
      const points = line.map((point) => eastNorthMeters(origin, point));
      for (let index = 1; index < points.length; index += 1) {
        const from = points[index - 1];
        const to = points[index];
        if (from !== undefined && to !== undefined) builder.addSegment(from, to);
      }
    }
    builder.joinCrossings();
    builder.spliceLooseEnds();
    const { nodes, edges } = builder.largestPart();
    return edges.length === 0 ? null : new WalkNetwork(origin, nodes, edges);
  }

  /** Metres of street and path in the network. */
  get length(): number {
    return this.#edges.reduce((sum, edge) => sum + edge.length, 0);
  }

  /** The point of the network nearest to `at`: where someone standing there would step onto it. */
  snap(at: LatLon): LatLon {
    return this.#latLon(this.#meet(at).at);
  }

  /**
   * The shortest way along the network from where `from` meets it to where `to` does, as the
   * points to walk through, both ends included.
   */
  way(from: LatLon, to: LatLon): LatLon[] {
    const start = this.#meet(from);
    const end = this.#meet(to);
    if (start.edge === end.edge) return [start.at, end.at].map((point) => this.#latLon(point));
    const startEdge = this.#edge(start.edge);
    const endEdge = this.#edge(end.edge);
    const { cost, previous } = this.#shortestFrom(
      [
        [startEdge.a, start.along * startEdge.length],
        [startEdge.b, (1 - start.along) * startEdge.length],
      ],
      [endEdge.a, endEdge.b],
    );
    // Into the last edge by whichever of its ends is reached for less, all the way to the point.
    const viaA = (cost[endEdge.a] ?? Infinity) + end.along * endEdge.length;
    const viaB = (cost[endEdge.b] ?? Infinity) + (1 - end.along) * endEdge.length;
    const nodes: number[] = [];
    for (let node = viaA <= viaB ? endEdge.a : endEdge.b; node !== -1;) {
      nodes.push(node);
      node = previous[node] ?? -1;
    }
    nodes.reverse();
    const points = [start.at, ...nodes.map((node) => this.#node(node)), end.at];
    return points.map((point) => this.#latLon(point));
  }

  /**
   * Dijkstra's search from several nodes at once, each with the cost of getting to it, until the
   * cheapest way to each of `targets` is known.
   */
  #shortestFrom(
    sources: readonly (readonly [number, number])[],
    targets: readonly number[],
  ): {
    cost: number[];
    previous: number[];
  } {
    const cost = this.#nodes.map(() => Infinity);
    const previous = this.#nodes.map(() => -1);
    const queue = new MinQueue();
    for (const [node, start] of sources) {
      if (start < (cost[node] ?? Infinity)) {
        cost[node] = start;
        queue.push(node, start);
      }
    }
    const unsettled = new Set(targets);
    for (let next = queue.pop(); next !== undefined && unsettled.size > 0; next = queue.pop()) {
      const [node, reached] = next;
      if (reached > (cost[node] ?? Infinity)) continue;
      unsettled.delete(node);
      for (const index of this.#at[node] ?? []) {
        const edge = this.#edge(index);
        const other = edge.a === node ? edge.b : edge.a;
        const through = reached + edge.length;
        if (through < (cost[other] ?? Infinity)) {
          cost[other] = through;
          previous[other] = node;
          queue.push(other, through);
        }
      }
    }
    return { cost, previous };
  }

  #meet(at: LatLon): Meeting {
    const point = eastNorthMeters(this.#origin, at);
    const near = (index: number) => {
      const edge = this.#edge(index);
      return nearestOnSegment(point, this.#node(edge.a), this.#node(edge.b));
    };
    // A network has at least one edge (see `from`), so there is always a nearest one.
    const edge = this.#grid.nearest(point, (index) => near(index).meters);
    return { edge, ...near(edge) };
  }

  #node(index: number): Plane {
    const node = this.#nodes[index];
    if (node === undefined) throw new Error(`no node ${String(index)}`);
    return node;
  }

  #edge(index: number): Edge {
    const edge = this.#edges[index];
    if (edge === undefined) throw new Error(`no edge ${String(index)}`);
    return edge;
  }

  #latLon(point: Plane): LatLon {
    return offsetMeters(this.#origin, point.north, point.east);
  }
}
