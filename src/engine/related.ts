import { CFG } from '../config';
import { getAllLinks, getAllNoteTags } from '../db/repositories';
import type { ID } from '../types';
import type { Related } from './api';
import { cosine, vectorIndex } from './vectors';

/** Five nearest neighbours with shared tags and link status (README 5.11). */
export async function relatedNotes(noteId: ID, k = 5): Promise<Related[]> {
  const embedding = vectorIndex.getNoteVector(noteId);
  if (!embedding) return [];
  const [noteTags, links] = await Promise.all([getAllNoteTags(), getAllLinks()]);
  const tagsByNote = new Map<ID, ID[]>();
  for (const row of noteTags) {
    const list = tagsByNote.get(row.noteId) ?? [];
    list.push(row.tagId);
    tagsByNote.set(row.noteId, list);
  }
  const current = new Set(tagsByNote.get(noteId) ?? []);
  const linked = new Set<ID>();
  for (const link of links) {
    if (link.fromId === noteId) linked.add(link.toId);
    if (link.toId === noteId) linked.add(link.fromId);
  }

  return vectorIndex.entries()
    .filter(([id]) => id !== noteId)
    .map(([id, vector]) => ({ id, sim: cosine(embedding, vector) }))
    .filter((entry) => entry.sim >= CFG.graph.semFloor)
    .sort((a, b) => b.sim - a.sim || a.id.localeCompare(b.id))
    .slice(0, k)
    .map((entry) => ({
      noteId: entry.id,
      sim: entry.sim,
      sharedTagIds: (tagsByNote.get(entry.id) ?? []).filter((tagId) => current.has(tagId)),
      linked: linked.has(entry.id),
    }));
}
