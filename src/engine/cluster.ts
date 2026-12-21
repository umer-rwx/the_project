import { CFG } from '../config';
import type { NoteCluster } from './cluster-core';
import { averageLinkClusters, type ClusterItem } from './cluster-core';
import type { ClusterReply, ClusterRequest } from './cluster.worker';
import { cosine } from './vectors';

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, {
  resolve: (clusters: NoteCluster[]) => void;
  reject: (error: Error) => void;
}>();

function failWorker(error: Error) {
  for (const job of pending.values()) job.reject(error);
  pending.clear();
  worker?.terminate();
  worker = null;
}

function ensureWorker(): Worker | null {
  if (worker) return worker;
  if (typeof Worker === 'undefined') return null;
  try {
    worker = new Worker(new URL('./cluster.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (event: MessageEvent<ClusterReply>) => {
      const job = pending.get(event.data.id);
      if (!job) return;
      pending.delete(event.data.id);
      job.resolve(event.data.clusters);
    };
    worker.onerror = worker.onmessageerror = () => {
      failWorker(new Error('Clustering worker failed'));
    };
    return worker;
  } catch {
    return null;
  }
}

/**
 * Flat average-link cut. Above 200 notes the work moves off the UI thread;
 * below that it runs synchronously.
 */
export function computeClusters(
  items: ClusterItem[],
  cutDist: number = CFG.cluster.cutDist,
): Promise<NoteCluster[]> {
  if (items.length <= 200) return Promise.resolve(averageLinkClusters(items, cutDist));
  const instance = ensureWorker();
  if (!instance) return Promise.resolve(averageLinkClusters(items, cutDist));
  return new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    const request: ClusterRequest = { id, items, cutDist };
    try {
      instance.postMessage(request);
    } catch (error) {
      failWorker(error instanceof Error ? error : new Error(String(error)));
    }
  });
}

/** Mean pairwise cosine inside a cluster; used as the coherence gate. */
export function clusterCoherence(ids: string[], vectors: Map<string, Float32Array>): number {
  const items = ids
    .map((id) => vectors.get(id))
    .filter((vector): vector is Float32Array => Boolean(vector));
  if (items.length < 2) return 1;
  let sum = 0;
  let pairs = 0;
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      sum += cosine(items[i], items[j]);
      pairs++;
    }
  }
  return pairs ? sum / pairs : 1;
}
