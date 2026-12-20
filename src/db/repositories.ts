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
    await db.rejections.where('tagId').equals(id).delete();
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
}

export async function exportAll(): Promise<string> {
  const [notes, chunks, tags, noteTags, noteLinks, rejections, dismissals, settings] =
    await Promise.all([
      db.notes.toArray(),
      db.chunks.toArray(),
      db.tags.toArray(),
      db.noteTags.toArray(),
      db.noteLinks.toArray(),
      db.rejections.toArray(),
      db.dismissals.toArray(),
      db.settings.toArray(),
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
  };
  return JSON.stringify(bundle);
}

export async function importAll(json: string): Promise<void> {
  const bundle = JSON.parse(json) as Partial<ExportBundle>;
  if (!bundle || !Array.isArray(bundle.notes)) throw new Error('Invalid backup file');
  await db.transaction(
    'rw',
    [
      db.notes, db.chunks, db.tags, db.noteTags, db.noteLinks,
      db.rejections, db.dismissals, db.settings,
    ],
    async () => {
      await Promise.all([
        db.notes.clear(), db.chunks.clear(), db.tags.clear(), db.noteTags.clear(),
        db.noteLinks.clear(), db.rejections.clear(), db.dismissals.clear(),
        db.settings.clear(),
      ]);
      await db.notes.bulkPut(bundle.notes ?? []);
      await db.chunks.bulkPut(bundle.chunks ?? []);
      await db.tags.bulkPut(bundle.tags ?? []);
      await db.noteTags.bulkPut(bundle.noteTags ?? []);
      await db.noteLinks.bulkPut(bundle.noteLinks ?? []);
      await db.rejections.bulkPut(bundle.rejections ?? []);
      await db.dismissals.bulkPut(bundle.dismissals ?? []);
      await db.settings.bulkPut(bundle.settings ?? []);
    },
  );
}

/* --------------------------------------------------------- sample workspace */

type SampleNote = {
  id: string;
  title: string;
  body: string;
  tags: string[];
  createdAt?: number;
};

const SAMPLE_NOTES: SampleNote[] = [
  {
    id: 'sample-deadlock',
    title: 'OS lab — deadlock',
    tags: ['os-lab', 'deadlock'],
    body: `Deadlock happens when threads waiting on each other each hold a resource the other needs. In the OS lab we built a tiny resource allocator and drew the wait-for graph by hand. Four conditions: mutual exclusion, hold and wait, no preemption, circular wait. Break any one and the cycle cannot form. Banker's algorithm checks whether a grant keeps the system in a safe state before it gives a resource away. I keep mixing up the safe sequence and the actual allocation order, so I wrote both in the margin of the handout. The demo with two threads and two locks was the clearest: T1 holds A and wants B, T2 holds B and wants A. Nothing moves until someone backs off.`,
  },
  {
    id: 'sample-banker',
    title: "Banker's algorithm notes",
    tags: ['os-lab'],
    body: `Assignment 3 is about the banker's algorithm. Need, allocation and available are three matrices and the safety check loops until it finds a process whose need fits the work vector. If no such process exists we are unsafe. I sketched a worked example with five processes and three resource types; the tricky bit is updating work after a process finishes. The lecture also covered deadlock avoidance versus detection, and why we usually just reboot in practice. Related to the deadlock lab note from last week.`,
  },
  {
    id: 'sample-scheduling',
    title: 'CPU scheduling cheat sheet',
    tags: ['os-lab'],
    body: `FCFS is easy but convoy effect is brutal. SJF is optimal for average waiting time if you know the burst lengths, which you never do. Round robin with a small quantum looks like FCFS; too small and context switches eat the CPU. The lab compared two scheduling algorithms on a trace of ten processes and I still think our priority scheduler starved the low-priority jobs. Need to mention aging as the fix in the writeup tomorrow.`,
  },
  {
    id: 'sample-japan-1',
    title: 'Japan trip — itinerary',
    tags: ['japan-trip', 'travel'],
    body: `Two weeks in Japan in April. Tokyo for four days, then the night train to Kyoto, a slow day in Nara with the deer, and finally Osaka for the food. The JR pass paid off only because of the Kyoto leg. I want to keep this vague note so I can find the whole trip later: flights, the little ryokan we booked, the rain on the second day, and the ramen place near the station whose name I never managed to write down.`,
  },
  {
    id: 'sample-japan-2',
    title: 'Kyoto temple list',
    tags: ['japan-trip'],
    body: `Saved from a half-remembered conversation about the trip: Fushimi Inari early in the morning before the crowds, Kiyomizu-dera in the afternoon, and the bamboo grove if we have time. The ryokan owner said the temple in Arashiyama is better at sunset. This is part of the same Japan trip as the itinerary note; keep the luggage at the station locker and walk.`,
  },
  {
    id: 'sample-japan-3',
    title: 'Japan food memories',
    tags: ['japan-trip', 'travel'],
    body: `The best meal of the trip was a tiny counter place in Osaka, maybe eight seats, with the chef making okonomiyaki in front of us. Also the convenience store egg sandwiches are unreasonably good. For the whole trip theme: Kyoto was quiet, Tokyo was loud, Nara had the deer, and I lost my umbrella somewhere on the train. Next time pack a folding one.`,
  },
  {
    id: 'sample-ml-1',
    title: 'ML course — lecture 4',
    tags: ['machine-learning', 'ml'],
    body: `Gradient descent notes from lecture four. Learning rate too large and the loss bounces; too small and nothing happens for an hour. We implemented a linear regression from scratch with numpy before being allowed to use sklearn. The tutorial asked why mean squared error is differentiable and nobody could answer. I wrote a half sentence about the chain rule and then got distracted by the person behind me asking about the deadline.`,
  },
  {
    id: 'sample-ml-2',
    title: 'ML flashcards',
    tags: ['ml'],
    body: `Quick recall sheet: precision versus recall, why we split data three ways, what overfitting looks like on a learning curve. The ml and machine-learning tags are a mess — this note uses the short one, lecture notes use the long one. Should merge them eventually. Bias variance tradeoff example with the polynomial degree plot from the course.`,
  },
  {
    id: 'sample-tableau-1',
    title: 'Tableau COVID story draft',
    tags: [],
    body: `Started a Tableau story about the first wave of COVID numbers. Three sheets: cases by week, deaths by age band, and a map that is honestly too busy. The point I want to make is that the second chart tells a very different story from the first. Need to find the dataset again and recheck the dates before anyone sees this.`,
  },
  {
    id: 'sample-tableau-2',
    title: 'Tableau story colour notes',
    tags: [],
    body: `For the Tableau COVID story, keep one accent colour and use a grey ramp for everything else. The map is unreadable with eight categorical colours, so cut it to four buckets. Tooltips should say the week and the value, not just the raw number. Remember the legend is not the only place the meaning should live.`,
  },
];

/** Idempotent: adds a small, self-contained demo workspace without deleting user notes. */
export async function loadSampleWorkspace(): Promise<Note[]> {
  const now = Date.now();
  const notes: Note[] = [];
  const tags: Tag[] = [];
  const noteTags: NoteTag[] = [];
  const tagIds = new Map<string, ID>();

  for (const name of ['os-lab', 'deadlock', 'japan-trip', 'travel', 'machine-learning', 'ml']) {
    const id = `sample-tag-${slugify(name)}`;
    tagIds.set(name, id);
    tags.push({
      id,
      name: slugify(name),
      parentId: null,
      origin: 'user',
      createdAt: now,
    });
  }

  SAMPLE_NOTES.forEach((sample, i) => {
    notes.push({
      id: sample.id,
      title: sample.title,
      body: sample.body,
      createdAt: sample.createdAt ?? now - (SAMPLE_NOTES.length - i) * 86_400_000,
      updatedAt: now - (SAMPLE_NOTES.length - i) * 86_400_000,
    });
    for (const name of sample.tags) {
      const tagId = tagIds.get(name);
      if (tagId) {
        noteTags.push({
          noteId: sample.id,
          tagId,
          createdAt: now,
          source: 'manual',
        });
      }
    }
  });

  await db.transaction(
    'rw',
    [db.notes, db.tags, db.noteTags],
    async () => {
      await db.tags.bulkPut(tags);
      await db.notes.bulkPut(notes);
      await db.noteTags.bulkPut(noteTags);
    },
  );
  return notes;
}
