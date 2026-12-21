import { CFG } from '../config';
import {
  deleteNoteTag,
  deleteTag,
  getAllDismissals,
  getAllNoteTags,
  getAllNotes,
  getAllTags,
  getNoteIdsForTag,
  getTag,
  putNoteTag,
  putTag,
} from '../db/repositories';
import { hashText, slugify } from '../lib/text';
import type { ID, Tag } from '../types';
import type { Proposal } from './api';
import { clusterCoherence, computeClusters } from './cluster';
import { groupSet } from './collections';
import { labelClusters } from './ctfidf';
import { validParent } from './hierarchy';
import { createTagEngine, getCentroids, invalidateTagStats } from './tagger';
import { cosine, vectorIndex } from './vectors';

function key(parts: string[]): string {
  return hashText([...parts].sort().join('|'));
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
      const proposalKey = key([a.id, b.id]);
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
    const proposalKey = key([child.id, best.tag.id]);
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
    if (!name) return;
    const tag = await createTagEngine(name);
    for (const noteId of edits?.noteIds ?? proposal.noteIds) {
      await putNoteTag({ noteId, tagId: tag.id, createdAt: Date.now(), source: 'accepted' });
    }
    invalidateTagStats();
    return;
  }
  if (proposal.kind === 'merge') {
    const keep = await getTag(proposal.keepTagId);
    const drop = await getTag(proposal.dropTagId);
    if (!keep || !drop) return;
    const [dropNoteIds, keepNoteIds] = await Promise.all([
      getNoteIdsForTag(drop.id),
      getNoteIdsForTag(keep.id),
    ]);
    const existing = new Set(keepNoteIds);
    for (const noteId of dropNoteIds) {
      if (!existing.has(noteId)) {
        await putNoteTag({ noteId, tagId: keep.id, createdAt: Date.now(), source: 'accepted' });
      }
      await deleteNoteTag(noteId, drop.id);
    }
    await deleteTag(drop.id);
    invalidateTagStats();
    return;
  }
  const tags = await getAllTags();
  if (!validParent(proposal.childTagId, proposal.parentTagId, tags)) return;
  const child = await getTag(proposal.childTagId);
  if (!child) return;
  await putTag({ ...child, parentId: proposal.parentTagId });
  invalidateTagStats();
}
