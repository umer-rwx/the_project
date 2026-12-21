import { beforeEach, describe, expect, it, vi } from 'vitest';
import corpusJson from '../../public/seed/corpus.json';
import queriesJson from '../../public/seed/queries.json';
import { CFG } from '../config';
import { chunkNote } from '../engine/chunk';
import { keywordIndex } from '../engine/keyword';
import { runSearch } from '../engine/search';
import { invalidateTagStats, suggestTags } from '../engine/tagger';
import { normalise, vectorIndex } from '../engine/vectors';
import { hashText, tokenize } from '../lib/text';
import { EvalIndex, evalTagging, SYSTEMS, type EvalNote } from './core';

// The engine reads its data through the repositories, so serve it the corpus.
const data = vi.hoisted(() => ({
  notes: [] as { id: string }[],
  tags: [] as { id: string; name: string; parentId: null }[],
  noteTags: [] as { noteId: string; tagId: string }[],
}));
vi.mock('../db/repositories', () => ({
  getAllNotes: async () => data.notes,
  getAllTags: async () => data.tags,
  getAllNoteTags: async () => data.noteTags,
  getAllRejections: async () => [],
  getNoteTags: async () => [],
  getTagByName: async () => undefined,
  putTag: async () => undefined,
  newId: () => 'id',
}));

// Snippet texts do not affect ranking.
vi.mock('../db/schema', () => ({ db: { chunks: { bulkGet: async () => [] } } }));
vi.mock('../engine/embed', () => ({
  engineStatus: () => ({ modelReady: true, progress: 1, queued: 0 }),
  embed: async (texts: string[]) => texts.map(wordVector),
}));

/** Shared words give similar vectors; letter triples keep two notes from tying. */
function wordVector(text: string): Float32Array {
  const out = new Float32Array(CFG.dim);
  const add = (token: string, weight: number) => {
    out[parseInt(hashText(token), 16) % CFG.dim] += weight;
  };
  for (const word of tokenize(text)) add(word, 1);
  for (let i = 0; i + 2 < text.length; i++) add(text.slice(i, i + 3).toLowerCase(), 0.12);
  return normalise(out);
}

const notes: EvalNote[] = corpusJson.flatMap((persona) => persona.notes).map((note) => ({
  ...note,
  chunks: chunkNote(note.title, note.body)
    .map((chunk) => ({ id: `${note.id}:${chunk.idx}`, embedding: wordVector(chunk.embedded) })),
}));
const index = new EvalIndex(notes);

beforeEach(() => {
  keywordIndex.clear();
  vectorIndex.clear();
  data.notes = notes;
  data.tags = [...new Set(notes.flatMap((n) => n.tags))].map((name) => ({ id: name, name, parentId: null }));
  data.noteTags = notes.flatMap((n) => n.tags.map((tagId) => ({ noteId: n.id, tagId })));
  for (const note of notes) {
    keywordIndex.add({ ...note, updatedAt: note.createdAt });
    vectorIndex.add(note.id, note.chunks);
  }
  invalidateTagStats();
});

describe('EvalIndex matches the engine', () => {
  it.each(SYSTEMS)('$id ranks like runSearch', async (system) => {
    for (const { text } of queriesJson) {
      const vector = wordVector(text);
      const engine = await runSearch(text, { mode: system.mode, useTags: system.useTags }, 0);
      expect(index.search(text, vector, system), text).toEqual(engine.hits.map((hit) => hit.noteId));
    }
  });

  it('suggests the same tags as suggestTags when a note has none', async () => {
    const all = data.noteTags;
    let compared = 0;
    for (const note of notes) {
      data.noteTags = all.filter((row) => row.noteId !== note.id);
      invalidateTagStats();
      const engine = (await suggestTags(note.id)).filter((s) => s.kind === 'existing');
      const mine = index.scoreTags(note.id).filter((s) => s.score >= CFG.tag.suggest).slice(0, 3);
      expect(mine.map((s) => s.tag), note.title).toEqual(engine.map((s) => s.name));
      compared += engine.length;
    }
    expect(compared).toBeGreaterThan(0);
  });
});

describe('evalTagging', () => {
  const rows = [
    { truth: new Set(['a', 'b']), scored: [{ tag: 'a', score: 0.9 }, { tag: 'x', score: 0.5 }, { tag: 'b', score: 0.1 }] },
    { truth: new Set(['c']), scored: [{ tag: 'y', score: 0.2 }] },
  ];
  it('scores only the suggestions that would be shown', () => {
    expect(evalTagging(rows, 0.45, 0.65)).toEqual({
      notes: 2, suggestions: 2, confident: 1, p3: 0.5, r3: 0.25, coverage: 0.5, confidentPrecision: 1,
    });
  });
  it('reports no precision when nothing is shown', () => {
    expect(evalTagging(rows, 0.95, 0.95)).toMatchObject({ p3: null, confidentPrecision: null });
  });
});
