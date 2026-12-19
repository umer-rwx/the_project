import { useLiveQuery } from 'dexie-react-hooks';
import type { ID, Note, NoteTag, Tag } from '../types';
import { db } from './schema';
import { getAllNotes, getNoteTags } from './repositories';

export type TagWithCount = Tag & { noteCount: number };
export type NoteTagWithTag = NoteTag & { tag?: Tag };

/** Notes sorted by updatedAt, reactive. */
export function useNotes(): Note[] | undefined {
  return useLiveQuery(() => getAllNotes(), []);
}

export function useNote(id: ID | undefined): Note | undefined {
  return useLiveQuery(async () => (id ? await db.notes.get(id) : undefined), [id]);
}

/** Tags joined with their note counts, ready for a tree view. */
export function useTags(): TagWithCount[] | undefined {
  return useLiveQuery(async () => {
    const [tags, rows] = await Promise.all([db.tags.toArray(), db.noteTags.toArray()]);
    const counts = new Map<ID, number>();
    for (const row of rows) counts.set(row.tagId, (counts.get(row.tagId) ?? 0) + 1);
    return tags
      .map((tag) => ({ ...tag, noteCount: counts.get(tag.id) ?? 0 }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, []);
}

export function useNoteTags(noteId: ID | undefined): NoteTagWithTag[] | undefined {
  return useLiveQuery(async () => {
    if (!noteId) return [];
    const [rows, tags] = await Promise.all([getNoteTags(noteId), db.tags.toArray()]);
    const byId = new Map(tags.map((tag) => [tag.id, tag]));
    return rows
      .map((row) => ({ ...row, tag: byId.get(row.tagId) }))
      .sort((a, b) => a.createdAt - b.createdAt);
  }, [noteId]);
}
