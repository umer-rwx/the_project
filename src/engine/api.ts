import { CFG } from '../config';
import {
  deleteChunks,
  deleteLinks,
  getAllNotes,
  getAllTags,
  getChunks,
  getNote,
  dismiss,
  newId,
  putChunks,
  putLinks,
  putNoteTag,
  putRejection,
  getSetting,
  setSetting,
  deleteNoteTag,
  deleteNote,
} from '../db/repositories';
import { hashText, slugify, editDistance } from '../lib/text';
import { db } from '../db/schema';
import type { ID, Tag } from '../types';
import { chunkNote } from './chunk';
import {
  embed,
  engineStatus as embedStatus,
  initEmbeddings,
  onEngineStatus as onEmbedStatus,
} from './embed';
import { keywordIndex } from './keyword';
import { runSearch } from './search';
import {
  createTagEngine,
  invalidateTagStats,
  suggestTags as computeSuggestions,
} from './tagger';
import {
  acceptProposal as acceptProposalEngine,
  computeProposals as computeProposalsEngine,
} from './proposals';
import { relatedNotes as relatedNotesEngine } from './related';
import { buildGraph as buildGraphEngine } from './graph';
import { cosine, vectorIndex } from './vectors';

// Startup and retry restore the semantic index before advertising semantic search.
let rebuilding = 0;
let restoreFailed = false;
const listeners = new Set<(status: ReturnType<typeof engineStatus>) => void>();
function notifyStatus() {
  for (const cb of listeners) cb(engineStatus());
}
onEmbedStatus(notifyStatus);

export type SearchMode = 'keyword' | 'semantic' | 'hybrid';
export interface SearchOpts { mode: SearchMode; limit?: number; useTags?: boolean }
export interface SearchHit {
  noteId: ID; score: number; snippet: string;          // snippet may contain <mark>
  matchedTagIds: ID[];
  parts: { sem?: number; kw?: number; tag?: number };  // for the debug view
}
export interface TagHit { tagId: ID; sim: number; noteCount: number }
export interface SearchResult { hits: SearchHit[]; tagHits: TagHit[]; ms: number; seq: number }

export async function search(query: string, opts: SearchOpts, seq: number): Promise<SearchResult> {
  try {
    const effective = engineStatus().modelReady ? opts : { ...opts, mode: 'keyword' as const };
    return await runSearch(query, effective, seq);
  } catch {
    return { hits: [], tagHits: [], ms: 0, seq };
  }
}

export function engineStatus(): { modelReady: boolean; progress: number; queued: number } {
  const { modelReady, progress, queued } = embedStatus();
  return { modelReady: modelReady && !rebuilding && !restoreFailed, progress, queued: queued + rebuilding };
}
export function onEngineStatus(cb: (s: ReturnType<typeof engineStatus>) => void): () => void {
  listeners.add(cb);
  cb(engineStatus());
  return () => listeners.delete(cb);
}

/** Chunk, embed changed chunks, update note vector, keyword index, links. Idempotent. */
export async function indexNote(noteId: ID): Promise<void> {
  const note = await getNote(noteId);
  if (!note) return;

  // Keyword search is available immediately, before embeddings finish.
  keywordIndex.add(note);

  // During a slow or failed start, return promptly so the editor can index
  // later saves by keyword. Restoration re-reads the latest persisted notes.
  if (embedStatus().modelReady) {
    const prepared = chunkNote(note.title, note.body);
    const previous = await getChunks(noteId);
    const cached = new Map(previous.filter(chunk =>
      chunk.source === 'model' && chunk.embedding instanceof Float32Array &&
      chunk.embedding.length === CFG.dim
    ).map(chunk => [chunk.idx, chunk]));
    const reusable = prepared.map(part => {
      const old = cached.get(part.idx);
      return old?.hash === part.hash ? old : undefined;
    });
    const changed = prepared.filter((_, i) => !reusable[i]);
    const vectors = changed.length ? await embed(changed.map(part => part.embedded), 'passage') : [];
    let at = 0;
    const chunks = prepared.map((part, i) => reusable[i] ?? {
      id: newId(), noteId, idx: part.idx, text: part.text, hash: part.hash,
      embedding: vectors[at++], source: 'model' as const,
    });

    // Never discard the old chunks until model inference has succeeded.
    const committed = await db.transaction('rw', db.notes, db.chunks, async () => {
      const latest = await getNote(noteId);
      if (!latest || latest.title !== note.title || latest.body !== note.body) return false;
      await deleteChunks(noteId);
      await putChunks(chunks);
      vectorIndex.add(noteId, chunks);
      await db.notes.update(noteId, {
        embedding: vectorIndex.getNoteVector(noteId),
        textHash: hashText(`${note.title}\n${note.body}`),
      });
      return true;
    });
    if (!committed) return;
  } else {
    vectorIndex.remove(noteId);
  }

  // Resolve [[Title]] links case-insensitively whenever a note is indexed.
  const titles = [...note.body.matchAll(/\[\[([^\]]+)\]\]/g)]
    .map((match) => match[1].trim().toLowerCase())
    .filter(Boolean);
  const allNotes = await getAllNotes();
  const linked = new Set<ID>();
  for (const title of titles) {
    const target = allNotes.find((candidate) => candidate.title.toLowerCase() === title);
    if (target && target.id !== noteId) linked.add(target.id);
  }
  await deleteLinks(noteId);
  await putLinks([...linked].map((toId) => ({ fromId: noteId, toId })));

  invalidateTagStats();
}

export async function removeNote(noteId: ID): Promise<void> {
  await deleteNote(noteId);
  keywordIndex.remove(noteId);
  vectorIndex.remove(noteId);
  invalidateTagStats();
}

export async function rebuildAll(onProgress?: (done: number, total: number) => void): Promise<void> {
  rebuilding++;
  notifyStatus();
  try {
    const existing = await getAllNotes();
    keywordIndex.clear();
    vectorIndex.clear();
    invalidateTagStats();
    for (const note of existing) keywordIndex.add(note);
    await initEmbeddings();
    await ensureNameEmbeddings();
    // Notes can be created, edited or deleted while the worker loads.
    const notes = await getAllNotes();
    for (let i = 0; i < notes.length; i++) {
      await indexNote(notes[i].id);
      onProgress?.(i + 1, notes.length);
    }
    invalidateTagStats();
    restoreFailed = false;
  } catch (error) {
    restoreFailed = true;
    throw error;
  } finally {
    rebuilding--;
    notifyStatus();
  }
}

void rebuildAll().catch(error => console.error('Semantic indexing unavailable. Keyword search remains available.', error));

export interface TagSuggestion {
  kind: 'existing' | 'new';
  tagId?: ID; name: string; score: number; band: 'confident' | 'plain';
  reasons: { centroid: number; vote: number; neighbourIds: ID[] };
}
export function suggestTags(noteId: ID): Promise<TagSuggestion[]> {
  return computeSuggestions(noteId);
}

async function ensureNameEmbeddings(): Promise<Tag[]> {
  const tags = await getAllTags();
  // Legacy tag names carry no source field. Refresh them once using the
  // existing settings table and update only the derived vector column.
  const key = 'tag-name-embeddings:' + CFG.model + ':q8';
  const migrated = await getSetting<boolean>(key);
  const missing = tags.filter(tag => !migrated || !(tag.nameEmbedding instanceof Float32Array)
    || tag.nameEmbedding.length !== CFG.dim);
  if (missing.length) {
    const vectors = await embed(missing.map(tag => tag.name), 'passage');
    for (let i = 0; i < missing.length; i++) {
      missing[i].nameEmbedding = vectors[i];
      await db.tags.update(missing[i].id, { nameEmbedding: vectors[i] });
    }
  }
  if (!migrated) await setSetting(key, true);
  return tags;
}

export async function matchTagName(typed: string): Promise<{ lexical: Tag[]; similar: { tag: Tag; sim: number }[] }> {
  const ready = engineStatus().modelReady;
  const tags = ready ? await ensureNameEmbeddings() : await getAllTags();
  const needle = slugify(typed);
  const lexical = tags
    .filter((tag) => {
      if (!needle) return false;
      return tag.name.startsWith(needle)
        || tag.name.includes(needle)
        || editDistance(tag.name, needle) <= 2;
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  if (!needle) return { lexical: [], similar: [] };
  if (!ready) return { lexical, similar: [] };
  const [typedVector] = await embed([needle], 'query');
  const similar = tags
    .filter((tag) => !lexical.includes(tag) && tag.nameEmbedding)
    .map((tag) => ({ tag, sim: cosine(typedVector, tag.nameEmbedding!) }))
    .filter((entry) => entry.sim >= CFG.tag.nameMatch)
    .sort((a, b) => b.sim - a.sim)
    .slice(0, 5);
  return { lexical, similar };
}

export function createTag(name: string): Promise<Tag> {
  return createTagEngine(name);
}

export async function applyTag(
  noteId: ID,
  tagId: ID,
  source: 'manual' | 'accepted' | 'auto',
  score?: number,
): Promise<void> {
  await putNoteTag({ noteId, tagId, createdAt: Date.now(), score, source });
  invalidateTagStats();
}

export async function removeTag(noteId: ID, tagId: ID, opts?: { reject?: boolean }): Promise<void> {
  if (opts?.reject) {
    await rejectSuggestion(noteId, tagId);
    return;
  }
  await deleteNoteTag(noteId, tagId);
  invalidateTagStats();
}

export async function rejectSuggestion(noteId: ID, tagId: ID): Promise<void> {
  await putRejection({ noteId, tagId, createdAt: Date.now() });
  await deleteNoteTag(noteId, tagId);
  invalidateTagStats();
}

export interface Related { noteId: ID; sim: number; sharedTagIds: ID[]; linked: boolean }
/** Day 2: nearest-neighbour rail. */
export function relatedNotes(noteId: ID, k = 5): Promise<Related[]> {
  return relatedNotesEngine(noteId, k);
}

export type Proposal =
  | { kind: 'new-tag'; key: string; name: string; noteIds: ID[]; coherence: number }
  | { kind: 'merge';   key: string; keepTagId: ID; dropTagId: ID; sim: number }
  | { kind: 'parent';  key: string; childTagId: ID; parentTagId: ID; confidence: number };
/** Day 2: clustering and proposals. */
export function computeProposals(): Promise<Proposal[]> {
  return computeProposalsEngine();
}
export function acceptProposal(
  p: Proposal,
  edits?: { name?: string; noteIds?: ID[] },
): Promise<void> {
  return acceptProposalEngine(p, edits);
}
export async function dismissProposal(key: string): Promise<void> {
  await dismiss(key);
}

export interface GraphNode { id: ID; title: string; cluster: number; radius: number; tagIds: ID[]; x?: number; y?: number }
export interface GraphEdge { a: ID; b: ID; w: number; cos: number; jaccard: number; linked: boolean }
export interface Graph { nodes: GraphNode[]; edges: GraphEdge[]; clusters: { id: number; label: string; noteIds: ID[] }[] }
/** Day 2: force-graph data. */
export function buildGraph(view: 'combined' | 'semantic' | 'tags' | 'links'): Promise<Graph> {
  return buildGraphEngine(view);
}
