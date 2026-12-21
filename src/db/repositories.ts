import type {
  AppEvent,
  Chunk,
  EventType,
  ID,
  Note,
  NoteLink,
  NoteTag,
  Rejection,
  Tag,
} from '../types';
import { slugify } from '../lib/text';
import { db, type Setting } from './schema';
import { buildSeedRows, fetchCorpus } from './seed';

export function newId(): ID {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

/* ------------------------------------------------------------------ notes */

export type NoteInput = Partial<Note> & Pick<Note, 'title' | 'body'>;

export async function saveNote(input: NoteInput): Promise<Note> {
  const now = Date.now();
  const existing = input.id ? await db.notes.get(input.id) : undefined;
  const note: Note = {
    id: existing?.id ?? input.id ?? newId(),
    title: input.title,
    body: input.body,
    createdAt: existing?.createdAt ?? input.createdAt ?? now,
    updatedAt: now,
    embedding: input.embedding ?? existing?.embedding,
    textHash: input.textHash ?? existing?.textHash,
  };
  await db.notes.put(note);
  return note;
}

export async function getNote(id: ID): Promise<Note | undefined> {
  return db.notes.get(id);
}

export async function getAllNotes(): Promise<Note[]> {
  const notes = await db.notes.toArray();
  return notes.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function deleteNote(id: ID): Promise<void> {
  await db.transaction(
    'rw',
    [db.notes, db.chunks, db.noteTags, db.noteLinks, db.rejections],
    async () => {
      await db.notes.delete(id);
      await db.chunks.where('noteId').equals(id).delete();
      await db.noteTags.where('noteId').equals(id).delete();
      await db.noteLinks.where('fromId').equals(id).delete();
      await db.noteLinks.where('toId').equals(id).delete();
      await db.rejections.where('noteId').equals(id).delete();
    },
  );
}

/* ----------------------------------------------------------------- chunks */

export async function getChunks(noteId: ID): Promise<Chunk[]> {
  const chunks = await db.chunks.where('noteId').equals(noteId).toArray();
  return chunks.sort((a, b) => a.idx - b.idx);
}

export async function getAllChunks(): Promise<Chunk[]> {
  return db.chunks.toArray();
}

export async function putChunks(chunks: Chunk[]): Promise<void> {
  if (chunks.length) await db.chunks.bulkPut(chunks);
}

export async function deleteChunks(noteId: ID): Promise<void> {
  await db.chunks.where('noteId').equals(noteId).delete();
}

/* ------------------------------------------------------------------- tags */

export async function getAllTags(): Promise<Tag[]> {
  return db.tags.toArray();
}

export async function getTag(id: ID): Promise<Tag | undefined> {
  return db.tags.get(id);
}

export async function getTagByName(name: string): Promise<Tag | undefined> {
  return db.tags.where('name').equals(slugify(name)).first();
}

export async function putTag(tag: Tag): Promise<void> {
  await db.tags.put(tag);
}

export async function putTags(tags: Tag[]): Promise<void> {
  if (tags.length) await db.tags.bulkPut(tags);
}

export async function deleteTag(id: ID): Promise<void> {
  await db.transaction('rw', [db.tags, db.noteTags, db.rejections], async () => {
    await db.tags.delete(id);
    await db.noteTags.where('tagId').equals(id).delete();
    // rejections has no tagId index (only [noteId+tagId]), so scan the table.
    await db.rejections.filter((row) => row.tagId === id).delete();
  });
}

/* --------------------------------------------------------------- noteTags */

export async function getAllNoteTags(): Promise<NoteTag[]> {
  return db.noteTags.toArray();
}

export async function getNoteTags(noteId: ID): Promise<NoteTag[]> {
  return db.noteTags.where('noteId').equals(noteId).toArray();
}

export async function getNoteIdsForTag(tagId: ID): Promise<ID[]> {
  const rows = await db.noteTags.where('tagId').equals(tagId).toArray();
  return rows.map((r) => r.noteId);
}

export async function putNoteTag(row: NoteTag): Promise<void> {
  await db.noteTags.put(row);
}

export async function deleteNoteTag(noteId: ID, tagId: ID): Promise<void> {
  await db.noteTags.delete([noteId, tagId]);
}

export async function deleteNoteTags(noteId: ID): Promise<void> {
  await db.noteTags.where('noteId').equals(noteId).delete();
}

/* -------------------------------------------------------------- noteLinks */

export async function getAllLinks(): Promise<NoteLink[]> {
  return db.noteLinks.toArray();
}

export async function putLinks(links: NoteLink[]): Promise<void> {
  if (links.length) await db.noteLinks.bulkPut(links);
}

export async function deleteLinks(noteId: ID): Promise<void> {
  await db.noteLinks.where('fromId').equals(noteId).delete();
}

/* -------------------------------------------------------------- rejections */

export async function getAllRejections(): Promise<Rejection[]> {
  return db.rejections.toArray();
}

export async function getRejections(noteId: ID): Promise<Rejection[]> {
  return db.rejections.where('noteId').equals(noteId).toArray();
}

export async function putRejection(row: Rejection): Promise<void> {
  await db.rejections.put(row);
}

export async function deleteRejection(noteId: ID, tagId: ID): Promise<void> {
  await db.rejections.delete([noteId, tagId]);
}

/* -------------------------------------------------------------- dismissals */

export async function getAllDismissals(): Promise<{ key: string }[]> {
  return db.dismissals.toArray();
}

export async function isDismissed(key: string): Promise<boolean> {
  return (await db.dismissals.get(key)) !== undefined;
}

export async function dismiss(key: string): Promise<void> {
  await db.dismissals.put({ key });
}

/* ------------------------------------------------------------------ events */

export async function logEvent(
  type: EventType,
  payload: Record<string, unknown> = {},
): Promise<void> {
  await db.events.add({ ts: Date.now(), type, payload });
}

export async function getEvents(): Promise<AppEvent[]> {
  return db.events.toArray();
}

/* ---------------------------------------------------------------- settings */

export async function getSetting<T>(key: string): Promise<T | undefined> {
  const row = await db.settings.get(key);
  return row?.value as T | undefined;
}

export async function setSetting(key: string, value: unknown): Promise<void> {
  await db.settings.put({ key, value } satisfies Setting);
}

/* ------------------------------------------------------------ export/import */

export interface ExportBundle {
  version: 1;
  exportedAt: number;
  notes: Note[];
  chunks: Chunk[];
  tags: Tag[];
  noteTags: NoteTag[];
  noteLinks: NoteLink[];
  rejections: Rejection[];
  dismissals: { key: string }[];
  settings: Setting[];
  events?: AppEvent[];                         // absent in older backups
}

/** JSON has no typed arrays: write vectors as plain number arrays. */
function encodeVectors(_key: string, value: unknown): unknown {
  return value instanceof Float32Array ? Array.from(value) : value;
}

/** Restore a vector; older backups hold it as an {"0": x, "1": y} object. */
function toVector(value: unknown): Float32Array | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const numbers = Array.isArray(value) ? value : Object.values(value);
  return numbers.length ? Float32Array.from(numbers as number[]) : undefined;
}

export async function exportAll(): Promise<string> {
  const [notes, chunks, tags, noteTags, noteLinks, rejections, dismissals, settings, events] =
    await Promise.all([
      db.notes.toArray(),
      db.chunks.toArray(),
      db.tags.toArray(),
      db.noteTags.toArray(),
      db.noteLinks.toArray(),
      db.rejections.toArray(),
      db.dismissals.toArray(),
      db.settings.toArray(),
      db.events.toArray(),
    ]);
  const bundle: ExportBundle = {
    version: 1,
    exportedAt: Date.now(),
    notes,
    chunks,
    tags,
    noteTags,
    noteLinks,
    rejections,
    dismissals,
    settings,
    events,
  };
  return JSON.stringify(bundle, encodeVectors);
}

export async function importAll(json: string): Promise<void> {
  const bundle = JSON.parse(json) as Partial<ExportBundle>;
  if (!bundle || !Array.isArray(bundle.notes)) throw new Error('Invalid backup file');
  const notes = bundle.notes.map((note) => ({ ...note, embedding: toVector(note.embedding) }));
  // A chunk without a usable vector is dropped; reindexing recreates it.
  const chunks = (bundle.chunks ?? []).flatMap((chunk) => {
    const embedding = toVector(chunk.embedding);
    return embedding ? [{ ...chunk, embedding }] : [];
  });
  const tags = (bundle.tags ?? []).map((tag) => ({
    ...tag,
    centroid: toVector(tag.centroid),
    nameEmbedding: toVector(tag.nameEmbedding),
  }));
  await db.transaction(
    'rw',
    [
      db.notes, db.chunks, db.tags, db.noteTags, db.noteLinks,
      db.rejections, db.dismissals, db.settings, db.events,
    ],
    async () => {
      await Promise.all([
        db.notes.clear(), db.chunks.clear(), db.tags.clear(), db.noteTags.clear(),
        db.noteLinks.clear(), db.rejections.clear(), db.dismissals.clear(),
        db.settings.clear(),
      ]);
      await db.notes.bulkPut(notes);
      await db.chunks.bulkPut(chunks);
      await db.tags.bulkPut(tags);
      await db.noteTags.bulkPut(bundle.noteTags ?? []);
      await db.noteLinks.bulkPut(bundle.noteLinks ?? []);
      await db.rejections.bulkPut(bundle.rejections ?? []);
      await db.dismissals.bulkPut(bundle.dismissals ?? []);
      await db.settings.bulkPut(bundle.settings ?? []);
      if (bundle.events) {
        await db.events.clear();
        await db.events.bulkPut(bundle.events);
      }
    },
  );
}

/* --------------------------------------------------------- sample workspace */

/**
 * Adds the seed corpus as a demo workspace. Safe to repeat: notes that already
 * exist are left as they are, and the user's own notes are never touched.
 */
export async function loadSampleWorkspace(): Promise<Note[]> {
  const corpus = await fetchCorpus();
  return db.transaction('rw', [db.notes, db.tags, db.noteTags], async () => {
    const [noteIds, existingTags] = await Promise.all([
      db.notes.toCollection().primaryKeys(),
      db.tags.toArray(),
    ]);
    const rows = buildSeedRows(corpus, new Set(noteIds), existingTags, Date.now());
    await db.tags.bulkAdd(rows.tags);
    await db.notes.bulkAdd(rows.notes);
    await db.noteTags.bulkPut(rows.noteTags);
    return rows.notes;
  });
}
