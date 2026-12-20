import { CFG } from '../config';
import {
  getAllLinks,
  getAllNotes,
  getAllNoteTags,
  getSetting,
  setSetting,
} from '../db/repositories';
import type { ID } from '../types';
import type { Graph, GraphEdge, GraphNode } from './api';
import { computeClusters } from './cluster';
import { labelClusters } from './ctfidf';
import { cosine, vectorIndex } from './vectors';

export type GraphView = 'combined' | 'semantic' | 'tags' | 'links';

export interface SavedPosition {
  id: ID;
  x: number;
  y: number;
}

const POSITION_KEY = 'map-positions';

export async function saveGraphPositions(positions: SavedPosition[]): Promise<void> {
  const current = await getSetting<Record<ID, { x: number; y: number }>>(POSITION_KEY) ?? {};
  for (const position of positions) current[position.id] = { x: position.x, y: position.y };
  await setSetting(POSITION_KEY, current);
}

function jaccard(a: Set<ID>, b: Set<ID>): number {
  if (a.size === 0 && b.size === 0) return 0;
  let intersection = 0;
  for (const id of a) if (b.has(id)) intersection++;
  return intersection / (a.size + b.size - intersection);
}

/** Weighted similarity graph with cluster colours and saved positions. */
export async function buildGraph(view: GraphView): Promise<Graph> {
  const [notes, noteTags, links, saved] = await Promise.all([
    getAllNotes(),
    getAllNoteTags(),
    getAllLinks(),
    getSetting<Record<ID, { x: number; y: number }>>(POSITION_KEY),
  ]);
  const visible = notes
    .filter((note) => vectorIndex.getNoteVector(note.id))
    .slice(0, 300);
  if (visible.length === 0) return { nodes: [], edges: [], clusters: [] };

  const tagsByNote = new Map<ID, Set<ID>>();
  for (const row of noteTags) {
    const set = tagsByNote.get(row.noteId) ?? new Set<ID>();
    set.add(row.tagId);
    tagsByNote.set(row.noteId, set);
  }
  const linkedPairs = new Set<string>();
  const pairKey = (a: ID, b: ID) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  for (const link of links) linkedPairs.add(pairKey(link.fromId, link.toId));

  const items = visible.map((note) => ({ id: note.id, vector: vectorIndex.getNoteVector(note.id)! }));
  const clusters = await computeClusters(items);
  const labels = labelClusters(clusters, notes);
  const clusterOf = new Map<ID, number>();
  clusters.forEach((cluster, index) => cluster.ids.forEach((id) => clusterOf.set(id, index)));

  const nodes: GraphNode[] = visible.map((note) => {
    const position = saved?.[note.id];
    return {
      id: note.id,
      title: note.title,
      cluster: clusterOf.get(note.id) ?? -1,
      radius: 4 + Math.min(10, Math.sqrt((note.title.length + note.body.length) / 200)),
      tagIds: [...(tagsByNote.get(note.id) ?? [])],
      x: position?.x,
      y: position?.y,
    };
  });

  const edges: GraphEdge[] = [];
  for (let i = 0; i < visible.length; i++) {
    for (let j = i + 1; j < visible.length; j++) {
      const a = visible[i];
      const b = visible[j];
      const cos = cosine(vectorIndex.getNoteVector(a.id)!, vectorIndex.getNoteVector(b.id)!);
      const tagOverlap = jaccard(
        tagsByNote.get(a.id) ?? new Set<ID>(),
        tagsByNote.get(b.id) ?? new Set<ID>(),
      );
      const linked = linkedPairs.has(pairKey(a.id, b.id));
      let w: number;
      let drawn: boolean;
      switch (view) {
        case 'semantic': {
          w = Math.max(0, Math.min(1, (cos - CFG.graph.semFloor) / CFG.graph.semSpan));
          drawn = w >= CFG.graph.minW;
          break;
        }
        case 'tags':
          w = tagOverlap;
          drawn = w >= 0.20;
          break;
        case 'links':
          w = linked ? 1 : 0;
          drawn = linked;
          break;
        default: {
          const semantic = Math.max(0, Math.min(1, (cos - CFG.graph.semFloor) / CFG.graph.semSpan));
          w = CFG.graph.wSem * semantic + CFG.graph.wTag * tagOverlap + (linked ? CFG.graph.wLink : 0);
          drawn = w >= CFG.graph.minW || linked;
        }
      }
      if (!drawn) continue;
      edges.push({ a: a.id, b: b.id, w, cos, jaccard: tagOverlap, linked });
    }
  }

  // At most six strongest edges per node; explicit links are never dropped.
  const byNode = new Map<ID, GraphEdge[]>();
  for (const edge of edges) {
    for (const id of [edge.a, edge.b]) {
      const list = byNode.get(id) ?? [];
      list.push(edge);
      byNode.set(id, list);
    }
  }
  const keep = new Set<GraphEdge>();
  for (const list of byNode.values()) {
    list.sort((x, y) => Number(y.linked) - Number(x.linked) || y.w - x.w);
    let kept = 0;
    for (const edge of list) {
      if (kept >= CFG.graph.maxEdgesPerNode && !edge.linked) continue;
      keep.add(edge);
      kept++;
    }
  }

  const clustered = labels
    .map((label) => ({ id: label.id, label: label.label || 'unlabelled', noteIds: label.noteIds }))
    .filter((cluster) => cluster.noteIds.some((id) => clusterOf.has(id)));

  return { nodes, edges: [...keep], clusters: clustered };
}
