// The queue of a shortest-way search (walkways.ts): nodes by what it costs to reach them.

/** A binary heap of nodes by cost, cheapest first. */
export class MinQueue {
  readonly #heap: [number, number][] = [];

  push(node: number, cost: number): void {
    const heap = this.#heap;
    heap.push([node, cost]);
    for (let child = heap.length - 1; child > 0;) {
      const parent = (child - 1) >> 1;
      const [up, down] = [heap[parent], heap[child]];
      if (up === undefined || down === undefined || up[1] <= down[1]) break;
      heap[parent] = down;
      heap[child] = up;
      child = parent;
    }
  }

  pop(): [number, number] | undefined {
    const heap = this.#heap;
    const top = heap[0];
    const last = heap.pop();
    if (top === undefined || last === undefined || heap.length === 0) return top;
    heap[0] = last;
    for (let parent = 0; ;) {
      const left = 2 * parent + 1;
      const smallest = [left, left + 1].reduce(
        (best, child) =>
          (heap[child]?.[1] ?? Infinity) < (heap[best]?.[1] ?? Infinity) ? child : best,
        parent,
      );
      if (smallest === parent) break;
      const [a, b] = [heap[parent], heap[smallest]];
      if (a === undefined || b === undefined) break;
      heap[parent] = b;
      heap[smallest] = a;
      parent = smallest;
    }
    return top;
  }
}
