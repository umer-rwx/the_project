import { CFG } from '../config';
import {
  getAllDismissals,
  getAllNoteTags,
  getAllNotes,
  getAllTags,
  getTagByName,
  newId,
} from '../db/repositories';
import { db } from '../db/schema';
import { hashText, slugify } from '../lib/text';
import type { ID, Tag } from '../types';
import type { Proposal } from './api';
import { clusterCoherence, computeClusters } from './cluster';
import { groupSet } from './collections';
import { labelClusters } from './ctfidf';
import { embed, engineStatus } from './embed';
import { validParent } from './hierarchy';
import { getCentroids, invalidateTagStats } from './tagger';
import { cosine, vectorIndex } from './vectors';

function key(parts: string[]): string {
  return hashText([...parts].sort().join('|'));
}

function mergeKey(a: ID, b: ID): string {
  const [first, second] = a < b ? [a, b] : [b, a];
  return hashText(`merge|${first}|${second}`);
}

function parentKey(childId: ID, parentId: ID): string {
  return hashText(`parent|${childId}|${parentId}`);
}

export async function computeProposals(): Promise<Proposal[]> {
  const [notes, tags, noteTags, dismissed] = await Promise.all([
    getAllNotes(),
    getAllTags(),
    getAllNoteTags(),
    getAllDismissals(),
  ]);
  const dismissedKeys = new Set(dismissed.map((row) => row.key));
  const noteIdSet = new Set(notes.map((note) => note.id));
  const vectors = new Map<ID, Float32Array>(
    vectorIndex.entries().filter(([id]) => noteIdSet.has(id)),
  );
  const proposals: Proposal[] = [];
  if (vectors.size < 6) return proposals;

  // 1. New-tag proposals from coherent, untagged clusters.
  const clusters = await computeClusters(
    [...vectors].map(([id, vector]) => ({ id, vector })),
  );
  const labels = labelClusters(clusters, notes);
  clusters.forEach((cluster, index) => {
    if (cluster.ids.length < CFG.cluster.minSize) return;
    const coherence = clusterCoherence(cluster.ids, vectors);
    if (coherence < CFG.cluster.minCoherence) return;
    const members = new Set(cluster.ids);
    const coverage = new Map<ID, number>();
    for (const row of noteTags) {
      if (members.has(row.noteId)) coverage.set(row.tagId, (coverage.get(row.tagId) ?? 0) + 1);
    }
    const covered = [...coverage.values()].some((count) => count / members.size >= CFG.cluster.coverTag);
    if (covered) return;
    const proposalKey = key(cluster.ids);
    if (dismissedKeys.has(proposalKey)) return;
    proposals.push({
      kind: 'new-tag',
      key: proposalKey,
      name: labels[index]?.slug ?? slugify(labels[index]?.label ?? 'new-tag'),
      noteIds: cluster.ids,
      coherence,
    });
  });

  // 2. Merge proposals: similar centroids or near-identical names.
  const centroids = await getCentroids();
  const tagCounts = new Map<ID, number>();
  for (const row of noteTags) tagCounts.set(row.tagId, (tagCounts.get(row.tagId) ?? 0) + 1);

  for (let i = 0; i < tags.length; i++) {
    for (let j = i + 1; j < tags.length; j++) {
      const a = tags[i];
      const b = tags[j];
      const bothTagged = (tagCounts.get(a.id) ?? 0) >= 2 && (tagCounts.get(b.id) ?? 0) >= 2;
      const centroidSim = centroids.has(a.id) && centroids.has(b.id)
        ? cosine(centroids.get(a.id)!, centroids.get(b.id)!)
        : 0;
      const nameSim = a.nameEmbedding && b.nameEmbedding
        ? cosine(a.nameEmbedding, b.nameEmbedding)
        : 0;
      const merge = centroidSim >= CFG.tag.mergeSim && bothTagged
        || nameSim >= CFG.tag.mergeSim;
      if (!merge) continue;
      const proposalKey = mergeKey(a.id, b.id);
      if (dismissedKeys.has(proposalKey)) continue;
      const keep = (tagCounts.get(a.id) ?? 0) >= (tagCounts.get(b.id) ?? 0) ? a : b;
      const drop = keep.id === a.id ? b : a;
      proposals.push({
        kind: 'merge',
        key: proposalKey,
        keepTagId: keep.id,
        dropTagId: drop.id,
        sim: Math.max(centroidSim, nameSim),
      });
    }
  }

  // 3. Parent proposals from co-occurrence subsumption (day 3).
  const noteIdsByTag = groupSet(noteTags, (row) => row.tagId, (row) => row.noteId);
  for (const child of tags) {
    if (child.parentId || (tagCounts.get(child.id) ?? 0) < CFG.hierarchy.minNotes) continue;
    const childNotes = noteIdsByTag.get(child.id)!;
    let best: { tag: Tag; confidence: number } | null = null;
    for (const parent of tags) {
      if (parent.id === child.id || (tagCounts.get(parent.id) ?? 0) < CFG.hierarchy.minNotes) continue;
      const parentNotes = noteIdsByTag.get(parent.id)!;
      let intersection = 0;
      for (const id of childNotes) if (parentNotes.has(id)) intersection++;
      const pParentGivenChild = intersection / childNotes.size;
      const pChildGivenParent = intersection / parentNotes.size;
      if (pParentGivenChild < CFG.hierarchy.pChild || pChildGivenParent >= CFG.hierarchy.pParent) continue;
      if (!validParent(child.id, parent.id, tags)) continue;
      if (!best || tagCounts.get(parent.id)! < tagCounts.get(best.tag.id)!) {
        best = { tag: parent, confidence: pParentGivenChild };
      }
    }
    if (!best) continue;
    const proposalKey = parentKey(child.id, best.tag.id);
    if (dismissedKeys.has(proposalKey)) continue;
    proposals.push({
      kind: 'parent',
      key: proposalKey,
      childTagId: child.id,
      parentTagId: best.tag.id,
      confidence: best.confidence,
    });
  }

  return proposals;
}

export async function acceptProposal(
  proposal: Proposal,
  edits?: { name?: string; noteIds?: ID[] },
): Promise<void> {
  if (proposal.kind === 'new-tag') {
    const name = slugify(edits?.name ?? proposal.name);
    if (!name) throw new Error('Tag name cannot be empty.');
    const noteIds = [...new Set(edits?.noteIds ?? proposal.noteIds)];
    if (noteIds.length === 0) throw new Error('Select at least one note to tag.');

    // Compute the embedding before opening the IndexedDB transaction so the
    // transaction never spans an async Web Worker call.
    const existing = await getTagByName(name);
    const nameEmbedding = !existing && engineStatus().modelReady
      ? (await embed([name], 'passage'))[0]
      : undefined;

    await db.transaction('rw', [db.notes, db.tags, db.noteTags], async () => {
      const notes = await db.notes.bulkGet(noteIds);
      if (notes.some((note) => !note)) {
        throw new Error('One or more selected notes no longer exist.');
      }
      let tag = await db.tags.where('name').equals(name).first();
      if (!tag) {
        tag = {
          id: newId(),
          name,
          parentId: null,
          nameEmbedding,
          origin: 'user',
          createdAt: Date.now(),
        };
        await db.tags.put(tag);
      }
      const now = Date.now();
      for (const noteId of noteIds) {
        await db.noteTags.put({ noteId, tagId: tag.id, createdAt: now, source: 'accepted' });
      }
    });
    invalidateTagStats();
    return;
  }

  if (proposal.kind === 'merge') {
    if (proposal.keepTagId === proposal.dropTagId) {
      throw new Error('Cannot merge a tag into itself.');
    }
    await db.transaction('rw', [db.tags, db.noteTags, db.rejections], async () => {
      const [keep, drop, allTags] = await Promise.all([
        db.tags.get(proposal.keepTagId),
        db.tags.get(proposal.dropTagId),
        db.tags.toArray(),
      ]);
      if (!keep || !drop) {
        throw new Error('One or both tags no longer exist.');
      }
      if (allTags.some((tag) => tag.parentId === drop.id)) {
        throw new Error('Cannot merge away a parent tag because its children would lose their parent.');
      }
      const [dropRows, keepRows] = await Promise.all([
        db.noteTags.where('tagId').equals(drop.id).toArray(),
        db.noteTags.where('tagId').equals(keep.id).toArray(),
      ]);
      const existing = new Set(keepRows.map((row) => row.noteId));
      const now = Date.now();
      for (const row of dropRows) {
        if (!existing.has(row.noteId)) {
          await db.noteTags.put({ noteId: row.noteId, tagId: keep.id, createdAt: now, source: 'accepted' });
        }
      }
      await db.noteTags.where('tagId').equals(drop.id).delete();
      await db.rejections.where('tagId').equals(drop.id).delete();
      await db.tags.delete(drop.id);
    });
    invalidateTagStats();
    return;
  }

  await db.transaction('rw', [db.tags], async () => {
    const tags = await db.tags.toArray();
    const child = tags.find((tag) => tag.id === proposal.childTagId);
    if (!child || !tags.some((tag) => tag.id === proposal.parentTagId)) {
      throw new Error('One or both tags no longer exist.');
    }
    if (!validParent(proposal.childTagId, proposal.parentTagId, tags)) {
      throw new Error('This relationship would create a cycle or exceed three levels.');
    }
    await db.tags.put({ ...child, parentId: proposal.parentTagId });
  });
  invalidateTagStats();
}
