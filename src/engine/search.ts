import { CFG } from '../config';
import {
  getAllNoteTags,
  getAllNotes,
  getAllTags,
} from '../db/repositories';
import { db } from '../db/schema';
import type { ID } from '../types';
import { tokenize, slugify } from '../lib/text';
import type { SearchHit, SearchOpts, SearchResult, TagHit } from './api';
import { groupList } from './collections';
import { embed, engineStatus } from './embed';
import { keywordIndex } from './keyword';
import { descendantIds } from './hierarchy';
import { findTagHits, getCentroids } from './tagger';
import { cosine, vectorIndex } from './vectors';

export interface ParsedQuery {
  tags: string[];
  free: string;
}

/** Leading `#tag` tokens filter (AND, descendants included); the rest is text. */
export function parseQuery(query: string): ParsedQuery {
  const tokens = query.trim().split(/\s+/).filter(Boolean);
  const tags: string[] = [];
  while (tokens.length && tokens[0].startsWith('#')) {
    const tag = slugify(tokens.shift()!.slice(1));
    if (tag) tags.push(tag);
  }
  return { tags, free: tokens.join(' ') };
}

async function allowedNoteIds(filterTags: string[]): Promise<Set<ID> | null> {
  if (filterTags.length === 0) return null;
  const [allTags, noteTags] = await Promise.all([getAllTags(), getAllNoteTags()]);
  const byName = new Map(allTags.map((tag) => [tag.name, tag.id]));
  const ids = filterTags.map((name) => byName.get(name));
  if (ids.some((id) => !id)) return new Set();

  // AND semantics across tags; each tag matches notes with itself or any descendant.
  let allowed: Set<ID> | null = null;
  for (const tagId of ids as ID[]) {
    const withDescendants = descendantIds([tagId], allTags);
    const matches = new Set<ID>();
    for (const row of noteTags) {
      if (withDescendants.has(row.tagId)) matches.add(row.noteId);
    }
    if (allowed === null) {
      allowed = matches;
    } else {
      for (const noteId of allowed) {
        if (!matches.has(noteId)) allowed.delete(noteId);
      }
    }
    if (allowed.size === 0) return allowed;
  }
  return allowed;
}

function within(filter: Set<ID> | null, noteId: ID): boolean {
  return !filter || filter.has(noteId);
}

function plainSnippet(text: string, width = 200): string {
  const clean = text.trim().replace(/\s+/g, ' ');
  return clean.length > width ? `${clean.slice(0, width)}…` : clean;
}

/** Tag boost b(n) = lambda * max(0, max_t(q . c_t) - floor). */
function tagBoost(
  query: Float32Array,
  noteId: ID,
  tagIds: Map<ID, ID[]>,
  centroids: Map<ID, Float32Array>,
): number {
  const noteTagIds = tagIds.get(noteId) ?? [];
  if (noteTagIds.length === 0) return 0;
  let best = -Infinity;
  for (const tagId of noteTagIds) {
    const centroid = centroids.get(tagId);
    if (centroid) best = Math.max(best, cosine(query, centroid));
  }
  if (best === -Infinity) return 0;
  return CFG.search.tagLambda * Math.max(0, best - CFG.search.tagFloor);
}

export async function runSearch(
  query: string,
  opts: SearchOpts,
  seq: number,
): Promise<SearchResult> {
  const started = performance.now();
  const { tags: filterTags, free } = parseQuery(query);
  const filter = await allowedNoteIds(filterTags);
  const limit = opts.limit ?? CFG.search.limit;
  let mode: SearchOpts['mode'] = engineStatus().modelReady ? opts.mode : 'keyword';
  const useTags = opts.useTags !== false;
  const hits = new Map<ID, SearchHit>();
  const ranks = { sem: new Map<ID, number>(), kw: new Map<ID, number>() };

  // Keyword pass: synchronous and immediately available.
  const kwList = keywordIndex.search(free, CFG.search.pool).filter((hit) => within(filter, hit.noteId));
  kwList.forEach((hit, index) => {
    ranks.kw.set(hit.noteId, index + 1);
    hits.set(hit.noteId, {
      noteId: hit.noteId,
      score: hit.score,
      snippet: hit.snippet,
      matchedTagIds: [],
      parts: { kw: hit.score },
    });
  });

  let queryVector: Float32Array | null = null;
  if (free && mode !== 'keyword') {
    try {
      [queryVector] = await embed([free], 'query');
    } catch {
      // A failed worker must not discard the keyword results already computed.
      mode = 'keyword';
    }
  }

  const noteTagRows = await getAllNoteTags();
  const tagIds = groupList(noteTagRows, (row) => row.noteId, (row) => row.tagId);

  if (free && queryVector && (mode === 'semantic' || mode === 'hybrid')) {
    const semList = vectorIndex
      .topK(queryVector, CFG.search.pool, CFG.search.minSim)
      .filter((hit) => within(filter, hit.noteId));

    // Load only the winning chunks rather than deserializing the entire chunks table.
    const chunkRows = semList.length
      ? await db.chunks.bulkGet(semList.map((hit) => hit.chunkId))
      : [];
    const chunkTexts = new Map<ID, string>();
    for (const chunk of chunkRows) {
      if (chunk) chunkTexts.set(chunk.id, chunk.text);
    }
    const centroids = useTags ? await getCentroids() : new Map<ID, Float32Array>();
    const scored = semList.map((hit) => ({
      noteId: hit.noteId,
      sem: hit.sim,
      boost: useTags ? tagBoost(queryVector!, hit.noteId, tagIds, centroids) : 0,
      snippet: plainSnippet(chunkTexts.get(hit.chunkId) ?? ''),
      tagIds: tagIds.get(hit.noteId) ?? [],
    }));
    scored.sort((a, b) => (b.sem + b.boost) - (a.sem + a.boost));
    scored.forEach((entry, index) => {
      ranks.sem.set(entry.noteId, index + 1);
      const previous = hits.get(entry.noteId);
      hits.set(entry.noteId, {
        noteId: entry.noteId,
        score: entry.sem + entry.boost,
        snippet: previous?.snippet ?? entry.snippet,
        matchedTagIds: entry.tagIds,
        parts: { sem: entry.sem, tag: entry.boost || undefined, kw: previous?.parts.kw },
      });
    });
  }

  // Tag badges on result rows, including keyword-only hits.
  for (const hit of hits.values()) {
    if (hit.matchedTagIds.length === 0) hit.matchedTagIds = tagIds.get(hit.noteId) ?? [];
  }

  let result: SearchHit[];
  if (mode === 'keyword' || !free) {
    result = [...hits.values()].sort((a, b) => b.score - a.score);
  } else if (mode === 'semantic') {
    result = [...hits.values()].filter((hit) => hit.parts.sem !== undefined)
      .sort((a, b) => (b.parts.sem ?? 0) + (b.parts.tag ?? 0) - ((a.parts.sem ?? 0) + (a.parts.tag ?? 0)));
  } else {
    const rrf = (noteId: ID) => {
      let score = 0;
      const semRank = ranks.sem.get(noteId);
      const kwRank = ranks.kw.get(noteId);
      if (semRank) score += 1 / (CFG.search.rrfK + semRank);
      if (kwRank) score += 1 / (CFG.search.rrfK + kwRank);
      return score;
    };
    result = [...hits.values()]
      .map((hit) => ({ ...hit, score: rrf(hit.noteId) }))
      .filter((hit) => hit.score > 0)
      .sort((a, b) => b.score - a.score);
  }

  if (!free) {
    const notes = await getAllNotes();
    result = notes
      .filter((note) => within(filter, note.id))
      .slice(0, limit)
      .map((note) => ({
        noteId: note.id,
        score: 0,
        snippet: plainSnippet(note.body),
        matchedTagIds: tagIds.get(note.id) ?? [],
        parts: {},
      }));
  }

  const tagHits: TagHit[] = free
    ? await findTagHits(queryVector, tokenize(free))
    : [];
  return {
    hits: result.slice(0, limit),
    tagHits,
    ms: performance.now() - started,
    seq,
  };
}
