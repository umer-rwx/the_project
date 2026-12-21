/**
 * The engine's ranking, tagging and clustering rules over a self-contained
 * in-memory index, so an evaluation never reads or writes the user's database.
 * core.test.ts checks these against the real runSearch and suggestTags.
 */
import { CFG } from '../config';
import type { SeedNote, SeedQuery } from '../db/seed';
import { clusterCoherence } from '../engine/cluster';
import { averageLinkClusters } from '../engine/cluster-core';
import { KeywordIndex } from '../engine/keyword';
import type { SearchMode } from '../engine/api';
import { cosine, normalise, VectorIndex } from '../engine/vectors';
import type { ID } from '../types';
import { adjustedRand, charsToHit, hitAtK, precisionAtK, reciprocalRank } from './metrics';

export interface EvalNote extends SeedNote { chunks: { id: ID; embedding: Float32Array }[] }
export interface SystemConfig { id: string; name: string; mode: SearchMode; useTags: boolean }

/** README 9.2. */
export const SYSTEMS: SystemConfig[] = [
  { id: 'S1', name: 'Keyword', mode: 'keyword', useTags: false },
  { id: 'S2', name: 'Semantic', mode: 'semantic', useTags: false },
  { id: 'S3', name: 'Hybrid', mode: 'hybrid', useTags: false },
  { id: 'S4', name: 'Hybrid + tags', mode: 'hybrid', useTags: true },
];

export interface ScoredTag { tag: string; score: number }

export class EvalIndex {
  readonly notes: EvalNote[];
  readonly vectors = new VectorIndex();
  private keyword = new KeywordIndex();
  private byId: Map<ID, EvalNote>;
  private centroids: Map<string, Float32Array>;

  constructor(notes: EvalNote[]) {
    this.notes = notes;
    this.byId = new Map(notes.map((note) => [note.id, note]));
    for (const note of notes) {
      this.vectors.add(note.id, note.chunks);
      this.keyword.add({ ...note, updatedAt: note.createdAt });
    }
    this.centroids = this.buildCentroids();
  }

  /** Mean vector per tag; `without` leaves that note's own tags out. */
  private buildCentroids(without?: ID): Map<string, Float32Array> {
    const sums = new Map<string, Float32Array>();
    for (const note of this.notes) {
      const vector = this.vectors.getNoteVector(note.id);
      if (!vector || note.id === without) continue;
      for (const tag of note.tags) {
        const sum = sums.get(tag) ?? new Float32Array(CFG.dim);
        for (let i = 0; i < CFG.dim; i++) sum[i] += vector[i];
        sums.set(tag, sum);
      }
    }
    for (const sum of sums.values()) normalise(sum);
    return sums;
  }

  /** README 5.3. `queryVector` is only used by the semantic and hybrid modes. */
  search(query: string, queryVector: Float32Array | undefined, system: SystemConfig): ID[] {
    const keyword = system.mode === 'semantic'
      ? []
      : this.keyword.search(query, CFG.search.pool).map((hit) => hit.noteId);
    if (system.mode === 'keyword') return keyword.slice(0, CFG.search.limit);
    if (!queryVector) throw new Error(`No query vector for "${query}"`);

    const semantic = this.vectors
      .topK(queryVector, CFG.search.pool, CFG.search.minSim)
      .map((hit) => ({
        id: hit.noteId,
        score: hit.sim + (system.useTags ? this.tagBoost(queryVector, hit.noteId) : 0),
      }))
      .sort((a, b) => b.score - a.score)
      .map((hit) => hit.id);
    if (system.mode === 'semantic') return semantic.slice(0, CFG.search.limit);

    // Keyword hits enter first, so rank ties resolve as they do in the engine.
    const fused = new Map<ID, number>();
    for (const ranked of [keyword, semantic]) {
      ranked.forEach((id, index) => {
        fused.set(id, (fused.get(id) ?? 0) + 1 / (CFG.search.rrfK + index + 1));
      });
    }
    return [...fused].sort((a, b) => b[1] - a[1]).slice(0, CFG.search.limit).map(([id]) => id);
  }

  private tagBoost(query: Float32Array, noteId: ID): number {
    const sims = (this.byId.get(noteId)?.tags ?? []).map((tag) => cosine(query, this.centroids.get(tag)!));
    return sims.length ? CFG.search.tagLambda * Math.max(0, Math.max(...sims) - CFG.search.tagFloor) : 0;
  }

  /** README 5.4 scores for every tag, as if `noteId` carried no tags yet. */
  scoreTags(noteId: ID): ScoredTag[] {
    const vector = this.vectors.getNoteVector(noteId);
    if (!vector) return [];
    const centroids = this.buildCentroids(noteId);
    const neighbours = this.vectors.entries()
      .filter(([id]) => id !== noteId)
      .map(([id, other]) => ({ id, sim: cosine(vector, other) }))
      .filter((entry) => entry.sim >= CFG.tag.nbrMinSim)
      .sort((a, b) => b.sim - a.sim || a.id.localeCompare(b.id))
      .slice(0, CFG.tag.k);
    const total = neighbours.reduce((sum, entry) => sum + entry.sim, 0);
    const votes = new Map<string, number>();
    for (const { id, sim } of neighbours) {
      for (const tag of this.byId.get(id)!.tags) votes.set(tag, (votes.get(tag) ?? 0) + sim);
    }
    return [...centroids]
      .map(([tag, centroid]) => ({
        tag,
        score: CFG.tag.wCentroid * cosine(vector, centroid)
          + CFG.tag.wVote * (total > 0 ? (votes.get(tag) ?? 0) / total : 0),
      }))
      .sort((a, b) => b.score - a.score || a.tag.localeCompare(b.tag));
  }
}

/* -------------------------------------------------------------- retrieval */

export interface RetrievalRow {
  system: string; name: string;
  mrr: number; hit1: number; hit5: number; chars: number;
  p1: number; p3: number; p5: number;
}

const mean = (values: number[]): number =>
  values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;

/** `vectors` must hold every query and, for known-item queries, every word prefix. */
export function evalRetrieval(
  index: EvalIndex, queries: SeedQuery[], vectors: Map<string, Float32Array>,
): RetrievalRow[] {
  const known = queries.filter((query) => query.type === 'known');
  const topical = queries.filter((query) => query.type === 'topical');
  return SYSTEMS.map((system) => {
    const run = (text: string) => index.search(text, vectors.get(text), system);
    const q1 = known.map((query) => ({ ranked: run(query.text), relevant: new Set(query.relevant) }));
    const q2 = topical.map((query) => ({ ranked: run(query.text), relevant: new Set(query.relevant) }));
    const precision = (k: number) => mean(q2.map((r) => precisionAtK(r.ranked, r.relevant, k)));
    return {
      system: system.id,
      name: system.name,
      mrr: mean(q1.map((r) => reciprocalRank(r.ranked, r.relevant))),
      hit1: mean(q1.map((r) => hitAtK(r.ranked, r.relevant, 1))),
      hit5: mean(q1.map((r) => hitAtK(r.ranked, r.relevant, 5))),
      chars: mean(known.map((query) => charsToHit(run, query.text, query.relevant[0], 3))),
      p1: precision(1), p3: precision(3), p5: precision(5),
    };
  });
}

/** Every text whose embedding evalRetrieval needs: the queries and their word prefixes. */
export function queryTexts(queries: SeedQuery[]): string[] {
  const texts = new Set<string>();
  for (const query of queries) {
    texts.add(query.text);
    if (query.type !== 'known') continue;
    const words = query.text.trim().split(/\s+/);
    words.forEach((_, i) => texts.add(words.slice(0, i + 1).join(' ')));
  }
  return [...texts];
}

/* ---------------------------------------------------------------- tagging */

export interface LeaveOneOut { truth: Set<string>; scored: ScoredTag[] }
export interface TaggingRow {
  notes: number; suggestions: number; confident: number;
  /** Correct share of the suggestions shown (at most 3 a note); null when none are shown. */
  p3: number | null;
  r3: number; coverage: number;
  confidentPrecision: number | null;
}

export function leaveOneOut(index: EvalIndex): LeaveOneOut[] {
  return index.notes
    .filter((note) => note.tags.length > 0)
    .map((note) => ({ truth: new Set(note.tags), scored: index.scoreTags(note.id) }));
}

export function evalTagging(
  rows: LeaveOneOut[], suggest: number = CFG.tag.suggest, auto: number = CFG.tag.auto,
): TaggingRow {
  let shown = 0, correct = 0, confident = 0, confidentCorrect = 0, covered = 0;
  const recalls: number[] = [];
  for (const { truth, scored } of rows) {
    const top = scored.filter((entry) => entry.score >= suggest).slice(0, 3);
    const right = top.filter((entry) => truth.has(entry.tag)).length;
    const sure = top.filter((entry) => entry.score >= auto);
    shown += top.length;
    correct += right;
    confident += sure.length;
    confidentCorrect += sure.filter((entry) => truth.has(entry.tag)).length;
    if (top.length) covered++;
    recalls.push(right / truth.size);
  }
  return {
    notes: rows.length, suggestions: shown, confident,
    p3: shown ? correct / shown : null,
    r3: mean(recalls),
    coverage: rows.length ? covered / rows.length : 0,
    confidentPrecision: confident ? confidentCorrect / confident : null,
  };
}

/* ------------------------------------------------------------- clustering */

export interface ClusteringRow {
  clusters: number; ari: number; purity: number;
  proposals: number; goodProposals: number; proposalPrecision: number | null;
}

export function evalClustering(index: EvalIndex, cutDist: number = CFG.cluster.cutDist): ClusteringRow {
  const vectors = new Map(index.vectors.entries());
  const byId = new Map(index.notes.map((note) => [note.id, note]));
  const clusters = averageLinkClusters(
    index.notes.map((note) => ({ id: note.id, vector: vectors.get(note.id)! })), cutDist,
  );
  const clusterOf = new Map(clusters.flatMap((cluster, i) => cluster.ids.map((id) => [id, i] as const)));
  const topics = [...new Set(index.notes.map((note) => note.topics[0]))];
  const largest = (ids: ID[], labels: (note: EvalNote) => string[]) => {
    const counts = new Map<string, number>();
    for (const id of ids) for (const l of labels(byId.get(id)!)) counts.set(l, (counts.get(l) ?? 0) + 1);
    return Math.max(0, ...counts.values());
  };
  // The same gates as computeProposals: size, coherence, not already tagged.
  const proposals = clusters.filter(({ ids }) =>
    ids.length >= CFG.cluster.minSize
    && clusterCoherence(ids, vectors) >= CFG.cluster.minCoherence
    && largest(ids, (note) => note.tags) / ids.length < CFG.cluster.coverTag);
  const good = proposals.filter(({ ids }) => largest(ids, (note) => note.topics) / ids.length >= 0.8).length;
  return {
    clusters: clusters.length,
    ari: adjustedRand(
      index.notes.map((note) => clusterOf.get(note.id)!),
      index.notes.map((note) => topics.indexOf(note.topics[0])),
    ),
    purity: clusters.reduce((sum, { ids }) => sum + largest(ids, (note) => [note.topics[0]]), 0)
      / index.notes.length,
    proposals: proposals.length, goodProposals: good,
    proposalPrecision: proposals.length ? good / proposals.length : null,
  };
}

/* ---------------------------------------------------------------- replica */

/** Copies of the corpus with word-level and vector noise, for latency only. */
export function replicate(notes: EvalNote[], minChunks: number): EvalNote[] {
  const perCopy = notes.reduce((sum, note) => sum + note.chunks.length, 0);
  let seed = 1;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const out: EvalNote[] = [];
  for (let copy = 0; copy * perCopy < minChunks; copy++) {
    for (const note of notes) {
      out.push({
        ...note,
        id: `${note.id}-${copy}`,
        body: note.body.split(' ').map((w) => (random() < 0.1 ? `${w}${copy}` : w)).join(' '),
        chunks: note.chunks.map((chunk) => ({
          id: `${chunk.id}-${copy}`,
          embedding: normalise(chunk.embedding.map((x) => x + (random() - 0.5) * 0.02)),
        })),
      });
    }
  }
  return out;
}
