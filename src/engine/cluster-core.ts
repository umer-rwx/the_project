import type { ID } from '../types';
import { cosine } from './vectors';

export interface ClusterItem {
  id: ID;
  vector: Float32Array;
}

export interface NoteCluster {
  ids: ID[];
  /** Merge distance at which this cluster formed. */
  distance: number;
}

interface Node {
  ids: ID[];
  size: number;
  dist: Map<number, number>;
  mergedAt: number;
}

function pairKey(a: Node, b: Node): string {
  // Node.ids is kept sorted on creation, so index 0 is always the smallest id.
  const first = a.ids[0];
  const second = b.ids[0];
  return first < second ? `${first}|${second}` : `${second}|${first}`;
}

/**
 * Deterministic average-link agglomerative clustering (README 5.7). The
 * Lance-Williams update keeps the distance matrix incremental; ties are broken
 * by the lower sorted note id so runs are reproducible.
 */
export function averageLinkClusters(items: ClusterItem[], cutDist: number): NoteCluster[] {
  if (items.length === 0) return [];
  const nodes = new Map<number, Node>();
  let active: number[] = [];

  items.forEach((item, index) => {
    nodes.set(index, { ids: [item.id], size: 1, dist: new Map(), mergedAt: 0 });
    active.push(index);
  });
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const distance = 1 - cosine(items[i].vector, items[j].vector);
      nodes.get(i)!.dist.set(j, distance);
      nodes.get(j)!.dist.set(i, distance);
    }
  }
  let nextIndex = items.length;

  while (active.length > 1) {
    let bestDistance = Infinity;
    let bestKey = '';
    let bestI = -1;
    let bestJ = -1;
    for (let p = 0; p < active.length; p++) {
      for (let q = p + 1; q < active.length; q++) {
        const i = active[p];
        const j = active[q];
        const distance = nodes.get(i)!.dist.get(j) ?? Infinity;
        const key = pairKey(nodes.get(i)!, nodes.get(j)!);
        if (distance < bestDistance - 1e-12
          || (Math.abs(distance - bestDistance) <= 1e-12 && key < bestKey)) {
          bestDistance = distance;
          bestKey = key;
          bestI = i;
          bestJ = j;
        }
      }
    }
    if (bestDistance > cutDist) break;

    const a = nodes.get(bestI)!;
    const b = nodes.get(bestJ)!;
    const mergedIndex = nextIndex++;
    const merged: Node = {
      ids: [...a.ids, ...b.ids].sort(),
      size: a.size + b.size,
      dist: new Map(),
      mergedAt: bestDistance,
    };
    const others = active.filter((id) => id !== bestI && id !== bestJ);
    for (const other of others) {
      const dA = a.dist.get(other) ?? Infinity;
      const dB = b.dist.get(other) ?? Infinity;
      const d = (a.size * dA + b.size * dB) / merged.size;
      // Keep the matrix symmetric: later lookups read from either endpoint.
      merged.dist.set(other, d);
      nodes.get(other)!.dist.set(mergedIndex, d);
    }
    nodes.set(mergedIndex, merged);
    active = [...others, mergedIndex];
  }

  return active.map((index) => {
    const node = nodes.get(index)!;
    return { ids: node.ids, distance: node.mergedAt };
  });
}
