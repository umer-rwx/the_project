import { beforeEach, expect, it, vi } from 'vitest';
import type { Note, Tag, NoteTag, Rejection } from '../types';
import { invalidateTagStats, suggestTags } from './tagger';
import { vectorIndex } from './vectors';
import { CFG } from '../config';

const data = vi.hoisted(() => ({
  notes: [] as Note[], tags: [] as Tag[], assigned: [] as NoteTag[], rejected: [] as Rejection[],
}));
vi.mock('../db/repositories', () => ({
  getAllNotes: async () => data.notes,
  getAllTags: async () => data.tags,
  getAllNoteTags: async () => data.assigned,
  getAllRejections: async () => data.rejected,
}));

const tag: Tag = { id: 't', name: 'copper-zinc', parentId: null, origin: 'user', createdAt: 1 };
const vector = new Float32Array(CFG.dim);
vector[0] = 1;

beforeEach(() => {
  data.notes = [{ id: 'a', title: '', body: 'copper zinc '.repeat(20), createdAt: 1, updatedAt: 1 }];
  data.tags = [];
  data.assigned = [];
  data.rejected = [];
  vectorIndex.clear();
  vectorIndex.add('a', [{ id: 'chunk', embedding: vector }]);
  invalidateTagStats();
});

it('offers a first name at 40 words with zero tags but not at 39', async () => {
  expect(await suggestTags('a')).toMatchObject([{ kind: 'new', name: 'copper-zinc', band: 'plain' }]);
  data.notes[0].body = 'copper zinc '.repeat(19) + 'copper';
  expect(await suggestTags('a')).toEqual([]);
});

it('does not recycle a known, assigned or rejected name as a new tag', async () => {
  data.tags.push(tag);
  expect(await suggestTags('a')).toEqual([]);
  data.assigned.push({ noteId: 'a', tagId: tag.id, createdAt: 1, source: 'manual' });
  expect(await suggestTags('a')).toEqual([]);
  data.assigned = [];
  data.rejected.push({ noteId: 'a', tagId: tag.id, createdAt: 1 });
  expect(await suggestTags('a')).toEqual([]);
});

it('retains existing-tag confidence and excludes the tag once applied', async () => {
  data.tags.push(tag);
  for (let i = 0; i < 5; i++) {
    const noteId = 'other' + i;
    vectorIndex.add(noteId, [{ id: noteId, embedding: vector }]);
    data.assigned.push({ noteId, tagId: tag.id, createdAt: 1, source: 'manual' });
  }
  expect(await suggestTags('a')).toMatchObject([{ kind: 'existing', tagId: 't', band: 'confident', score: 1 }]);
  data.assigned.push({ noteId: 'a', tagId: tag.id, createdAt: 2, source: 'accepted' });
  expect(await suggestTags('a')).toEqual([]);
});
