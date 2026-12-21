import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CFG } from '../config';
import type { Note, NoteTag, Tag } from '../types';
import { keywordIndex } from './keyword';
import { vectorIndex } from './vectors';

const state = vi.hoisted(() => ({
  notes: [] as Note[],
  tags: [] as Tag[],
  noteTags: [] as NoteTag[],
  dismissals: [] as { key: string }[],
}));

vi.mock('../db/repositories', () => ({
  getAllNotes: async () => state.notes,
  getAllTags: async () => state.tags,
  getAllNoteTags: async () => state.noteTags,
  getAllRejections: async () => [],
  getAllDismissals: async () => state.dismissals,
  getTagByName: async (name: string) => state.tags.find((tag) => tag.name === name),
  newId: () => 'new-id',
}));

vi.mock('../db/schema', () => ({
  db: {
    tags: {
      get: async (id: string) => state.tags.find((tag) => tag.id === id),
      toArray: async () => state.tags,
      where: (field: string) => ({
        equals: (value: string) => ({
          first: async () => state.tags.find((tag) => tag[field as keyof Tag] === value),
        }),
      }),
      put: async (tag: Tag) => {
        const i = state.tags.findIndex((t) => t.id === tag.id);
        if (i >= 0) state.tags[i] = tag;
        else state.tags.push(tag);
      },
      delete: async (id: string) => {
        state.tags = state.tags.filter((t) => t.id !== id);
      },
    },
    noteTags: {
      where: (field: string) => ({
        equals: (value: string) => ({
          toArray: async () => state.noteTags.filter((r) => r[field as keyof NoteTag] === value),
          delete: async () => {
            state.noteTags = state.noteTags.filter((r) => r[field as keyof NoteTag] !== value);
          },
        }),
      }),
      put: async (row: NoteTag) => {
        const i = state.noteTags.findIndex((r) => r.noteId === row.noteId && r.tagId === row.tagId);
        if (i >= 0) state.noteTags[i] = row;
        else state.noteTags.push(row);
      },
    },
    rejections: {
      where: () => ({
        equals: () => ({
          delete: async () => {},
        }),
      }),
    },
    chunks: { bulkGet: async () => [] },
    transaction: async (_mode: string, _tables: unknown[], fn: () => Promise<void>) => fn(),
  },
}));

vi.mock('./embed', () => ({
  embed: async (texts: string[]) => texts.map(() => new Float32Array(CFG.dim)),
  engineStatus: () => ({ modelReady: false, progress: 0, queued: 0 }),
}));

beforeEach(() => {
  state.notes = [];
  state.tags = [];
  state.noteTags = [];
  state.dismissals = [];
  keywordIndex.clear();
  vectorIndex.clear();
});

describe('multi-tag search AND semantics', () => {
  it('requires every #tag filter (expanding descendants per tag) before truncating', async () => {
    const { runSearch } = await import('./search');
    const makeNote = (id: string): Note => ({ id, title: id, body: 'shared word', createdAt: 1, updatedAt: 1 });
    state.notes = [makeNote('n1'), makeNote('n2'), makeNote('n3')];
    for (const note of state.notes) keywordIndex.add(note);
    state.tags = [
      { id: 't-a', name: 'alpha', parentId: null, origin: 'user', createdAt: 1 },
      { id: 't-a1', name: 'alpha-sub', parentId: 't-a', origin: 'user', createdAt: 1 },
      { id: 't-b', name: 'beta', parentId: null, origin: 'user', createdAt: 1 },
    ];
    state.noteTags = [
      { noteId: 'n1', tagId: 't-a', createdAt: 1, source: 'manual' },
      { noteId: 'n2', tagId: 't-b', createdAt: 1, source: 'manual' },
      { noteId: 'n3', tagId: 't-a1', createdAt: 1, source: 'manual' },
      { noteId: 'n3', tagId: 't-b', createdAt: 1, source: 'manual' },
    ];

    const result = await runSearch('#alpha #beta shared', { mode: 'keyword' }, 1);
    expect(result.hits.map((hit) => hit.noteId)).toEqual(['n3']);
  });
});

describe('proposals key separation and error handling', () => {
  it('gives merge and parent proposals distinct dismissal keys for the same tag pair', async () => {
    const { computeProposals } = await import('./proposals');
    const unit = new Float32Array(CFG.dim);
    unit[0] = 1;
    state.notes = Array.from({ length: 6 }, (_, i) => ({
      id: `n${i}`, title: `Note ${i}`, body: 'alpha beta', createdAt: 1, updatedAt: 1,
    }));
    for (const note of state.notes) vectorIndex.add(note.id, [{ id: `c-${note.id}`, embedding: unit }]);
    state.tags = [
      { id: 'a', name: 'ml', parentId: null, nameEmbedding: unit, origin: 'user', createdAt: 1 },
      { id: 'b', name: 'machine-learning', parentId: null, nameEmbedding: unit, origin: 'user', createdAt: 1 },
    ];
    // Tag `a` is strictly subsumed by `b` (3 vs 5 notes), and both share identical centroids.
    state.noteTags = [
      { noteId: 'n0', tagId: 'a', createdAt: 1, source: 'manual' },
      { noteId: 'n1', tagId: 'a', createdAt: 1, source: 'manual' },
      { noteId: 'n2', tagId: 'a', createdAt: 1, source: 'manual' },
      { noteId: 'n0', tagId: 'b', createdAt: 1, source: 'manual' },
      { noteId: 'n1', tagId: 'b', createdAt: 1, source: 'manual' },
      { noteId: 'n2', tagId: 'b', createdAt: 1, source: 'manual' },
      { noteId: 'n3', tagId: 'b', createdAt: 1, source: 'manual' },
      { noteId: 'n4', tagId: 'b', createdAt: 1, source: 'manual' },
    ];

    const proposals = await computeProposals();
    const merge = proposals.find((p) => p.kind === 'merge');
    const parent = proposals.find((p) => p.kind === 'parent');
    expect(merge).toBeDefined();
    expect(parent).toBeDefined();
    expect(merge!.key).not.toBe(parent!.key);
  });

  it('rejects invalid proposal acceptances instead of silently returning', async () => {
    const { acceptProposal } = await import('./proposals');
    state.tags = [
      { id: 'parent', name: 'parent', parentId: null, origin: 'user', createdAt: 1 },
      { id: 'child', name: 'child', parentId: 'parent', origin: 'user', createdAt: 1 },
      { id: 'other', name: 'other', parentId: null, origin: 'user', createdAt: 1 },
    ];
    await expect(
      acceptProposal({ kind: 'new-tag', key: 'k', name: '---', noteIds: ['n1'], coherence: 0.9 }),
    ).rejects.toThrow(/empty/i);
    await expect(
      acceptProposal({ kind: 'merge', key: 'k', dropTagId: 'parent', keepTagId: 'other', sim: 0.9 }),
    ).rejects.toThrow(/children/i);
    await expect(
      acceptProposal({ kind: 'merge', key: 'k', dropTagId: 'missing', keepTagId: 'other', sim: 0.9 }),
    ).rejects.toThrow(/no longer exist/i);
    await expect(
      acceptProposal({ kind: 'parent', key: 'k', childTagId: 'parent', parentTagId: 'child', confidence: 0.9 }),
    ).rejects.toThrow(/cycle/i);
  });
});
