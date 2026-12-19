import { CFG } from '../config';
import { getAllNoteTags, getAllRejections, getAllTags } from '../db/repositories';
import type { ID } from '../types';
import { cosine, normalise, vectorIndex } from './vectors';
import type { TagSuggestion } from './api';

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

/** Day 2 fills this in; Day 1 keeps the engine contract stable. */
export async function suggestTags(_noteId: ID): Promise<TagSuggestion[]> {
  void _noteId;
  return [];
}
