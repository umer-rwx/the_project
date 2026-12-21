import { CFG } from '../config';
import type { ID } from '../types';

export function normalise(vec: Float32Array): Float32Array {
  let norm = 0;
  for (let i = 0; i < vec.length; i++) norm += vec[i] * vec[i];
  if (norm > 0) {
    const inv = 1 / Math.sqrt(norm);
    for (let i = 0; i < vec.length; i++) vec[i] *= inv;
  }
  return vec;
}

export function cosine(a: Float32Array, b: Float32Array): number {
  const n = Math.min(a.length, b.length);
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

export interface VectorHit {
  noteId: ID;
  chunkId: ID;
  sim: number;
}

/**
 * One Float32Array matrix with parallel id arrays. Removing a row swaps the
 * last row into the hole, so indexing stays O(1) and searches stay linear.
 */
export class VectorIndex {
  private dim = CFG.dim;
  private data = new Float32Array(0);
  private count = 0;
  private chunkIds: ID[] = [];
  private noteIds: ID[] = [];
  private rowsByNote = new Map<ID, number[]>();
  private noteVectors = new Map<ID, Float32Array>();

  get size(): number {
    return this.count;
  }

  clear(): void {
    this.data = new Float32Array(0);
    this.count = 0;
    this.chunkIds = [];
    this.noteIds = [];
    this.rowsByNote.clear();
    this.noteVectors.clear();
  }

  getNoteVector(noteId: ID): Float32Array | undefined {
    return this.noteVectors.get(noteId);
  }

  noteIdsWithVectors(): ID[] {
    return [...this.noteVectors.keys()];
  }

  private ensureCapacity(needed: number): void {
    if (needed <= this.data.length) return;
    let capacity = Math.max(this.dim * 16, this.data.length || this.dim);
    while (capacity < needed) capacity *= 2;
    const next = new Float32Array(capacity);
    next.set(this.data.subarray(0, this.count * this.dim));
    this.data = next;
  }

  /** Replaces all rows belonging to `noteId` with the supplied chunk vectors. */
  add(noteId: ID, chunks: { id: ID; embedding: Float32Array }[]): void {
    this.remove(noteId);
    if (chunks.length === 0) return;
    this.ensureCapacity((this.count + chunks.length) * this.dim);

    const sum = new Float32Array(this.dim);
    const rows: number[] = [];
    for (const chunk of chunks) {
      const row = this.count++;
      // Copy into a dim-sized buffer so shorter inputs are zero-padded rather
      // than leaving stale values from a previously removed row, and callers'
      // arrays are never mutated in place.
      const vector = new Float32Array(this.dim);
      vector.set(chunk.embedding.subarray(0, this.dim));
      normalise(vector);
      this.data.set(vector, row * this.dim);
      this.chunkIds[row] = chunk.id;
      this.noteIds[row] = noteId;
      rows.push(row);
      for (let i = 0; i < this.dim; i++) sum[i] += vector[i];
    }
    this.rowsByNote.set(noteId, rows);
    this.noteVectors.set(noteId, normalise(sum));
  }

  remove(noteId: ID): void {
    while ((this.rowsByNote.get(noteId)?.length ?? 0) > 0) {
      this.deleteRow(this.rowsByNote.get(noteId)![0]);
    }
    this.rowsByNote.delete(noteId);
    this.noteVectors.delete(noteId);
  }

  private deleteRow(row: number): void {
    const last = this.count - 1;
    const owner = this.noteIds[row];
    const ownerRows = this.rowsByNote.get(owner);
    if (ownerRows) {
      const at = ownerRows.indexOf(row);
      if (at >= 0) ownerRows.splice(at, 1);
      if (ownerRows.length === 0) this.rowsByNote.delete(owner);
    }
    if (row !== last) {
      this.data.copyWithin(row * this.dim, last * this.dim, (last + 1) * this.dim);
      const movedOwner = this.noteIds[last];
      this.noteIds[row] = movedOwner;
      this.chunkIds[row] = this.chunkIds[last];
      const movedRows = this.rowsByNote.get(movedOwner);
      if (movedRows) {
        const at = movedRows.indexOf(last);
        if (at >= 0) movedRows[at] = row;
      }
    }
    this.noteIds.pop();
    this.chunkIds.pop();
    this.count--;
  }

  /** Best chunk per note, above `minSim`, sorted by similarity. */
  topK(query: Float32Array, k: number, minSim = 0, allowed?: Set<ID> | null): VectorHit[] {
    const best = new Map<ID, VectorHit>();
    for (let row = 0; row < this.count; row++) {
      const noteId = this.noteIds[row];
      if (allowed && !allowed.has(noteId)) continue;
      const offset = row * this.dim;
      let dot = 0;
      for (let i = 0; i < this.dim; i++) dot += query[i] * this.data[offset + i];
      if (dot < minSim) continue;
      const current = best.get(noteId);
      if (!current || dot > current.sim) {
        best.set(noteId, { noteId, chunkId: this.chunkIds[row], sim: dot });
      }
    }
    return [...best.values()]
      .sort((a, b) => b.sim - a.sim)
      .slice(0, k);
  }

  /** All note vectors, used by related notes and tag centroids. */
  entries(): [ID, Float32Array][] {
    return [...this.noteVectors.entries()];
  }
}

export const vectorIndex = new VectorIndex();
