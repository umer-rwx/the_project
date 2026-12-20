import { CFG } from '../config';
import {
  getAllNoteTags,
  getAllNotes,
  getAllRejections,
  getAllTags,
  getNoteTags,
  getTagByName,
  newId,
  putTag,
} from '../db/repositories';
import type { ID, Note, Tag } from '../types';
import { slugify, tokenize } from '../lib/text';
import type { TagSuggestion } from './api';
import { embed } from './embed';
import { cosine, normalise, vectorIndex } from './vectors';

let cachedCentroids: Map<ID, Float32Array> | null = null;

/** Rocchio centroid c_t = norm(mean(positives) - beta * mean(rejections)). */
export async function getCentroids(): Promise<Map<ID, Float32Array>> {
  if (cachedCentroids) return cachedCentroids;
  const [tags, noteTags, rejections] = await Promise.all([
    getAllTags(),
    getAllNoteTags(),
    getAllRejections(),
  ]);
  const positives = new Map<ID, ID[]>();
  const negatives = new Map<ID, ID[]>();
  for (const row of noteTags) {
    const list = positives.get(row.tagId) ?? [];
    list.push(row.noteId);
    positives.set(row.tagId, list);
  }
  for (const row of rejections) {
    const list = negatives.get(row.tagId) ?? [];
    list.push(row.noteId);
    negatives.set(row.tagId, list);
  }

  const centroids = new Map<ID, Float32Array>();
  const mean = (ids: ID[]): Float32Array | null => {
    const vectors = ids
      .map((id) => vectorIndex.getNoteVector(id))
      .filter((v): v is Float32Array => Boolean(v));
    if (vectors.length === 0) return null;
    const sum = new Float32Array(CFG.dim);
    for (const v of vectors) for (let i = 0; i < CFG.dim; i++) sum[i] += v[i];
    return normalise(sum);
  };

  for (const tag of tags) {
    const pos = mean(positives.get(tag.id) ?? []);
    if (!pos) continue;
    const neg = mean(negatives.get(tag.id) ?? []);
    const centroid = neg
      ? normalise(Float32Array.from(pos, (v, i) => v - CFG.tag.rocchioNeg * neg[i]))
      : pos;
    centroids.set(tag.id, centroid);
  }
  cachedCentroids = centroids;
  return centroids;
}

export function invalidateTagStats(): void {
  cachedCentroids = null;
}

/** Tags related to a query vector and/or query words (README 5.3 step 5). */
export async function findTagHits(queryVector: Float32Array | null, words: string[]) {
  const [tags, noteTags, centroids] = await Promise.all([
    getAllTags(),
    getAllNoteTags(),
    getCentroids(),
  ]);
  const counts = new Map<ID, number>();
  for (const row of noteTags) counts.set(row.tagId, (counts.get(row.tagId) ?? 0) + 1);
  const lowerWords = words.map((w) => w.toLowerCase()).filter((w) => w.length >= 3);

  const hits = tags
    .map((tag) => {
      const sim = queryVector && centroids.has(tag.id)
        ? cosine(queryVector, centroids.get(tag.id)!)
        : 0;
      const nameHit = lowerWords.some((word) => tag.name.includes(word) || word.includes(tag.name));
      return { tagId: tag.id, sim, noteCount: counts.get(tag.id) ?? 0, nameHit };
    })
    .filter((hit) => hit.sim >= CFG.search.tagQuerySim || hit.nameHit)
    .sort((a, b) => Number(b.nameHit) - Number(a.nameHit) || b.sim - a.sim || b.noteCount - a.noteCount)
    .slice(0, 3)
    .map(({ tagId, sim, noteCount }) => ({ tagId, sim, noteCount }));
  return hits;
}

/** Top 2 TF-IDF terms of a note against the corpus (README 5.5). */
export async function noteTerms(note: Note, notes: Note[]): Promise<string[]> {
  const counts = (text: string, weight = 1) => {
    const map = new Map<string, number>();
    for (const word of tokenize(text)) map.set(word, (map.get(word) ?? 0) + weight);
    return map;
  };
  const tf = counts(note.body);
  for (const [word, count] of counts(note.title, 3)) tf.set(word, (tf.get(word) ?? 0) + count);
  const docFreq = new Map<string, number>();
  for (const other of notes) {
    const seen = new Set([...tokenize(other.body), ...tokenize(other.title)]);
    for (const word of seen) docFreq.set(word, (docFreq.get(word) ?? 0) + 1);
  }
  const n = Math.max(1, notes.length);
  return [...tf.entries()]
    .map(([word, count]) => ({
      word,
      weight: count * Math.log(1 + n / (1 + (docFreq.get(word) ?? 0))),
    }))
    .sort((a, b) => b.weight - a.weight || a.word.localeCompare(b.word))
    .slice(0, 2)
    .map((entry) => entry.word);
}

interface Candidate {
  tag: Tag;
  centroid: number;
  vote: number;
  neighbours: ID[];
  score: number;
}

/**
 * Existing-tag suggestions: centroid similarity plus a nearest-neighbour vote,
 * with the cold-start gate, confidence bands and "why" reasons from §5.4.
 */
export async function suggestTags(noteId: ID): Promise<TagSuggestion[]> {
  const [note, tags, noteTags, rejections, centroids] = await Promise.all([
    getAllNotes().then((list) => list.find((item) => item.id === noteId)),
    getAllTags(),
    getAllNoteTags(),
    getAllRejections(),
    getCentroids(),
  ]);
  const embedding = vectorIndex.getNoteVector(noteId);
  if (!embedding || !note) return [];

  const taggedNoteIds = new Set(noteTags.map((row) => row.noteId));
  if (taggedNoteIds.size < CFG.tag.minTaggedNotes) {
    return newTagSuggestion(note, availableTags(noteId, tags, noteTags, rejections));
  }

  const current = new Set(
    noteTags.filter((row) => row.noteId === noteId).map((row) => row.tagId),
  );
  const rejected = new Set(
    rejections.filter((row) => row.noteId === noteId).map((row) => row.tagId),
  );

  // k nearest other notes above the similarity floor.
  const neighbours = vectorIndex.entries()
    .filter(([id]) => id !== noteId)
    .map(([id, vector]) => ({ id, sim: cosine(embedding, vector) }))
    .filter((entry) => entry.sim >= CFG.tag.nbrMinSim)
    .sort((a, b) => b.sim - a.sim || a.id.localeCompare(b.id))
    .slice(0, CFG.tag.k);
  const simSum = neighbours.reduce((sum, entry) => sum + entry.sim, 0);

  const tagVotes = new Map<ID, number>();
  for (const neighbour of neighbours) {
    for (const row of noteTags) {
      if (row.noteId === neighbour.id) {
        tagVotes.set(row.tagId, (tagVotes.get(row.tagId) ?? 0) + neighbour.sim);
      }
    }
  }

  const candidates: Candidate[] = [];
  for (const tag of tags) {
    if (current.has(tag.id) || rejected.has(tag.id)) continue;
    const centroid = centroids.has(tag.id) ? cosine(embedding, centroids.get(tag.id)!) : 0;
    const vote = simSum > 0 ? (tagVotes.get(tag.id) ?? 0) / simSum : 0;
    const score = CFG.tag.wCentroid * centroid + CFG.tag.wVote * vote;
    if (score < CFG.tag.suggest) continue;
    const neighbourIds = neighbours
      .filter((entry) => noteTags.some((row) => row.noteId === entry.id && row.tagId === tag.id))
      .slice(0, 3)
      .map((entry) => entry.id);
    candidates.push({ tag, centroid, vote, neighbours: neighbourIds, score });
  }
  candidates.sort((a, b) => b.score - a.score || a.tag.name.localeCompare(b.tag.name));

  const suggestions: TagSuggestion[] = candidates.slice(0, 3).map((candidate) => ({
    kind: 'existing',
    tagId: candidate.tag.id,
    name: candidate.tag.name,
    score: candidate.score,
    band: candidate.score >= CFG.tag.auto ? 'confident' : 'plain',
    reasons: { centroid: candidate.centroid, vote: candidate.vote, neighbourIds: candidate.neighbours },
  }));

  // A new-name chip is offered only when no existing tag reached the plain band.
  if (suggestions.length === 0) {
    suggestions.push(...await newTagSuggestion(note, availableTags(noteId, tags, noteTags, rejections)));
  }
  return suggestions;
}

function availableTags(
  noteId: ID,
  tags: Tag[],
  noteTags: { noteId: ID; tagId: ID }[],
  rejections: { noteId: ID; tagId: ID }[],
): Tag[] {
  const current = new Set(noteTags.filter((row) => row.noteId === noteId).map((row) => row.tagId));
  const rejected = new Set(rejections.filter((row) => row.noteId === noteId).map((row) => row.tagId));
  return tags.filter((tag) => !current.has(tag.id) && !rejected.has(tag.id));
}

async function newTagSuggestion(note: Note, candidates: Tag[]): Promise<TagSuggestion[]> {
  const words = tokenize(`${note.title} ${note.body}`).length;
  if (words < 40 || candidates.length === 0) return [];
  const allNotes = await getAllNotes();
  const terms = await noteTerms(note, allNotes);
  if (terms.length < 2) return [];
  return [{
    kind: 'new',
    name: terms.join('-'),
    score: CFG.tag.suggest,
    band: 'plain',
    reasons: { centroid: 0, vote: 0, neighbourIds: [] },
  }];
}

/** Neighbours with a tag changed/removed should re-trigger suggestions. */
export async function neighbourTagChanged(noteId: ID): Promise<ID[]> {
  const embedding = vectorIndex.getNoteVector(noteId);
  if (!embedding) return [];
  return vectorIndex.entries()
    .filter(([id]) => id !== noteId)
    .map(([id, vector]) => ({ id, sim: cosine(embedding, vector) }))
    .filter((entry) => entry.sim >= CFG.tag.nbrMinSim)
    .sort((a, b) => b.sim - a.sim)
    .slice(0, CFG.tag.k)
    .map((entry) => entry.id);
}

export async function tagsForNote(noteId: ID): Promise<ID[]> {
  return (await getNoteTags(noteId)).map((row) => row.tagId);
}

/** Create (or reuse) a tag and compute its name embedding once. */
export async function createTagEngine(name: string): Promise<Tag> {
  const slug = slugify(name);
  if (!slug) throw new Error('Tag name cannot be empty');
  const existing = await getTagByName(slug);
  if (existing) return existing;
  const [nameEmbedding] = await embed([slug], 'passage');
  const tag: Tag = {
    id: newId(),
    name: slug,
    parentId: null,
    nameEmbedding,
    origin: 'user',
    createdAt: Date.now(),
  };
  await putTag(tag);
  return tag;
}
