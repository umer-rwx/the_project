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
  putTag,
  deleteNoteTag,
  deleteNote,
} from '../db/repositories';
import { hashText, slugify, editDistance } from '../lib/text';
import { db } from '../db/schema';
import type { ID, Tag } from '../types';
import { chunkNote } from './chunk';
import {
  embed,
  embedSource,
  embedWithSource,
  engineStatus as embedStatus,
  initEmbeddings,
  onEngineStatus as onEmbedStatus,
  onModelUpgrade,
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

// Start the worker/model at app start (the "hello" spike). Until it resolves,
// search falls back to keyword results and the palette shows progress.
void initEmbeddings();
// Indices live only in memory, so every page load must rebuild them from
// IndexedDB. Without this, notes saved in an earlier session are invisible to
// search until the user manually clicks "Load sample workspace" or "Reindex".
void rebuildAll();
// If the real model arrives after fallback indexing, re-embed. Chunk source
// tracking in indexNote makes this safe without clearing chunks first.
onModelUpgrade(() => { void rebuildAll(); });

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
    return await runSearch(query, opts, seq);
  } catch {
    // Database failures must not break the palette; there is no model error
    // path here because embedding always resolves (local fallback).
    return { hits: [], tagHits: [], ms: 0, seq };
  }
}

export function engineStatus(): { modelReady: boolean; progress: number; queued: number } {
  const { modelReady, progress, queued } = embedStatus();
  return { modelReady, progress, queued };
}
export function onEngineStatus(cb: (s: ReturnType<typeof engineStatus>) => void): () => void {
  return onEmbedStatus((s) => cb({ modelReady: s.modelReady, progress: s.progress, queued: s.queued }));
}

/** Chunk, embed changed chunks, update note vector, keyword index, links. Idempotent. */
export async function indexNote(noteId: ID): Promise<void> {
  const note = await getNote(noteId);
  if (!note) return;

  // Keyword search is available immediately, before embeddings finish.
  keywordIndex.add(note);

  const prepared = chunkNote(note.title, note.body);
  const previous = await getChunks(noteId);
  const byIndex = new Map(previous.map((chunk) => [chunk.idx, chunk]));
  const source = embedSource();
  const toEmbed: { idx: number; embedded: string }[] = [];
  for (const part of prepared) {
    const old = byIndex.get(part.idx);
    // Re-embed when the text changed OR the stored vector came from the other
    // embedder (e.g. hash chunks left over from before the model was bundled).
    if (!old || old.hash !== part.hash || old.source !== source) {
      toEmbed.push({ idx: part.idx, embedded: part.embedded });
    }
  }
  const result = toEmbed.length
    ? await embedWithSource(toEmbed.map((part) => part.embedded), 'passage')
    : { vectors: [] as Float32Array[], source };
  const vectors = result.vectors;

  let embeddedAt = 0;
  const chunks = prepared.map((part) => {
    const old = byIndex.get(part.idx);
    if (old && old.hash === part.hash && old.source === source) {
      return {
        id: old.id, noteId, idx: part.idx,
        text: part.text, hash: part.hash, embedding: old.embedding, source: old.source,
      };
    }
    return {
      id: newId(), noteId, idx: part.idx,
      text: part.text, hash: part.hash, embedding: vectors[embeddedAt++], source: result.source,
    };
  });

  await deleteChunks(noteId);
  await putChunks(chunks);
  vectorIndex.add(noteId, chunks);

  const noteVector = vectorIndex.getNoteVector(noteId);
  await db.notes.update(noteId, {
    embedding: noteVector,
    textHash: hashText(`${note.title}\n${note.body}`),
  });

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
  keywordIndex.clear();
  vectorIndex.clear();
  const notes = await getAllNotes();
  // Make every note keyword-searchable immediately, before any embedding wait.
  for (const note of notes) keywordIndex.add(note);
  for (let i = 0; i < notes.length; i++) {
    await indexNote(notes[i].id);
    onProgress?.(i + 1, notes.length);
  }
  invalidateTagStats();
}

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
  const missing = tags.filter((tag) => !tag.nameEmbedding);
  if (missing.length) {
    const vectors = await embed(missing.map((tag) => tag.name), 'passage');
    for (let i = 0; i < missing.length; i++) {
      missing[i].nameEmbedding = vectors[i];
      await putTag(missing[i]);
    }
  }
  return tags;
}

export async function matchTagName(typed: string): Promise<{ lexical: Tag[]; similar: { tag: Tag; sim: number }[] }> {
  const tags = await ensureNameEmbeddings();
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
