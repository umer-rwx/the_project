import type { ID } from '../types';
import { averageLinkClusters, type ClusterItem } from './cluster-core';

export interface ClusterRequest {
  id: number;
  items: ClusterItem[];
  cutDist: number;
}

export interface ClusterReply {
  id: number;
  clusters: { ids: ID[]; distance: number }[];
}

const ctx = self as unknown as {
  onmessage: ((event: MessageEvent<ClusterRequest>) => void) | null;
  postMessage: (message: ClusterReply) => void;
};

ctx.onmessage = (event) => {
  const { id, items, cutDist } = event.data;
  ctx.postMessage({ id, clusters: averageLinkClusters(items, cutDist) });
};
