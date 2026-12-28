import { describe, expect, it } from 'vitest';
import corpusJson from '../../public/seed/corpus.json';
import type { Tag } from '../types';
import { buildSeedRows, type SeedPersona } from './seed';

const corpus: SeedPersona[] = corpusJson;

describe('buildSeedRows', () => {
  it('creates every note once, with unique tag names and valid references', () => {
    const { notes, tags, noteTags } = buildSeedRows(corpus, new Set(), [], 1);
    expect(notes).toHaveLength(corpus.flatMap((persona) => persona.notes).length);
    expect(new Set(tags.map((tag) => tag.name)).size).toBe(tags.length);
    const noteIds = new Set(notes.map((note) => note.id));
    const tagIds = new Set(tags.map((tag) => tag.id));
    expect(noteTags.every((row) => noteIds.has(row.noteId) && tagIds.has(row.tagId))).toBe(true);
  });

  it('adds nothing on a second load', () => {
    const first = buildSeedRows(corpus, new Set(), [], 1);
    const second = buildSeedRows(corpus, new Set(first.notes.map((n) => n.id)), first.tags, 2);
    expect(second).toEqual({ notes: [], tags: [], noteTags: [] });
  });

  it('reuses a tag the user already has', () => {
    const mine: Tag = { id: 'mine', name: 'concurrency', parentId: null, origin: 'user', createdAt: 0 };
    const { tags, noteTags } = buildSeedRows(corpus, new Set(), [mine], 1);
    expect(tags.some((tag) => tag.name === 'concurrency')).toBe(false);
    expect(noteTags.some((row) => row.tagId === 'mine')).toBe(true);
  });
});
