import type { ID, Note, NoteTag, Tag } from '../types';
import { slugify } from '../lib/text';

/** Shape of public/seed/corpus.json, written by `npm run seed:build`. */
export interface SeedNote {
  id: ID; title: string; body: string;
  topics: string[]; tags: string[]; createdAt: number;
}
export interface SeedPersona {
  persona: string; vocab: string[]; topics: string[]; notes: SeedNote[];
}
/** Shape of public/seed/queries.json. */
export interface SeedQuery {
  id: ID; type: 'known' | 'topical'; text: string; relevant: ID[];
}

async function fetchSeed<T>(name: string): Promise<T[]> {
  const response = await fetch(`${import.meta.env.BASE_URL}seed/${name}`);
  // Static hosts with an SPA redirect answer a missing file with index.html.
  const isJson = response.headers.get('content-type')?.includes('json') ?? false;
  if (!response.ok || !isJson) throw new Error(`Could not load seed/${name}`);
  return response.json() as Promise<T[]>;
}

export const fetchCorpus = () => fetchSeed<SeedPersona>('corpus.json');
export const fetchQueries = () => fetchSeed<SeedQuery>('queries.json');

/**
 * Database rows for the corpus notes that are not stored yet. Tag names are
 * unique in the database, so a tag the user already has is reused.
 */
export function buildSeedRows(
  corpus: SeedPersona[],
  existingNoteIds: ReadonlySet<ID>,
  existingTags: Tag[],
  now: number,
): { notes: Note[]; tags: Tag[]; noteTags: NoteTag[] } {
  const notes: Note[] = [];
  const tags: Tag[] = [];
  const noteTags: NoteTag[] = [];
  const tagIds = new Map<string, ID>(existingTags.map((tag) => [tag.name, tag.id]));

  for (const seed of corpus.flatMap((persona) => persona.notes)) {
    if (existingNoteIds.has(seed.id)) continue;
    notes.push({
      id: seed.id, title: seed.title, body: seed.body,
      createdAt: seed.createdAt, updatedAt: seed.createdAt,
    });
    for (const raw of seed.tags) {
      const name = slugify(raw);
      let tagId = tagIds.get(name);
      if (!tagId) {
        tagId = `seed-tag-${name}`;
        tagIds.set(name, tagId);
        tags.push({ id: tagId, name, parentId: null, origin: 'user', createdAt: now });
      }
      noteTags.push({ noteId: seed.id, tagId, createdAt: seed.createdAt, source: 'manual' });
    }
  }
  return { notes, tags, noteTags };
}
