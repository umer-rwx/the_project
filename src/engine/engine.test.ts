import { describe, expect, it, vi } from 'vitest';
import { CFG } from '../config';
import type { Tag } from '../types';
import { averageLinkClusters } from './cluster-core';
import { validParent } from './hierarchy';
import { keywordSnippet } from './keyword';
import { VectorIndex } from './vectors';

describe('keywordSnippet', () => {
  it('highlights multiple terms in a single pass without corrupting <mark> tags', () => {
    const snippet = keywordSnippet('Book mark and benchmark notes', ['book', 'mark', 'benchmark']);
    expect(snippet).toBe('<mark>Book</mark> <mark>mark</mark> and <mark>benchmark</mark> notes');
    expect(snippet).not.toContain('<<mark>');
    expect(snippet).not.toContain('</<mark>');
  });
});

describe('VectorIndex', () => {
  it('zero-pads shorter embeddings without leaking stale values or mutating callers', () => {
    const index = new VectorIndex();
    const full = new Float32Array(CFG.dim);
    full.fill(1);
    index.add('old', [{ id: 'c1', embedding: full }]);
    index.remove('old');

    const short = new Float32Array([3, 4]);
    index.add('new', [{ id: 'c2', embedding: short }]);

    // Caller vector must remain untouched.
    expect(Array.from(short)).toEqual([3, 4]);

    const stored = index.getNoteVector('new')!;
    expect(stored[0]).toBeCloseTo(0.6, 5);
    expect(stored[1]).toBeCloseTo(0.8, 5);
    for (let i = 2; i < CFG.dim; i++) {
      expect(stored[i]).toBe(0);
    }
  });
});

describe('validParent', () => {
  const tag = (id: string, parentId: string | null = null): Tag => ({
    id,
    name: id,
    parentId,
    origin: 'user',
    createdAt: 1,
  });

  it('rejects re-parenting a tag whose subtree would exceed depth 3', () => {
    const tags = [tag('root'), tag('mid', 'root'), tag('sub'), tag('leaf', 'sub')];
    expect(validParent('sub', 'mid', tags)).toBe(false);
    expect(validParent('sub', 'root', tags)).toBe(true);
  });
});

describe('averageLinkClusters', () => {
  it('produces deterministic sorted clusters', () => {
    const vec = (x: number, y: number) => {
      const v = new Float32Array(CFG.dim);
      v[0] = x;
      v[1] = y;
      return v;
    };
    const clusters = averageLinkClusters([
      { id: 'c', vector: vec(1, 0) },
      { id: 'a', vector: vec(0.99, 0.1) },
      { id: 'b', vector: vec(0, 1) },
    ], 0.2);
    expect(clusters).toHaveLength(2);
    expect(clusters.map((cluster) => cluster.ids).sort((x, y) => x[0].localeCompare(y[0]))).toEqual([
      ['a', 'c'],
      ['b'],
    ]);
  });
});

describe('embed client queue guards', () => {
  it('returns empty array without constructing a worker and keeps progress monotonic', async () => {
    const calls: number[] = [];
    class FakeWorker {
      onmessage?: (event: { data: unknown }) => void;
      onerror?: () => void;
      onmessageerror?: () => void;
      terminate = vi.fn();
      constructor() { calls.push(1); }
      postMessage(job: { id: number; texts: string[] }) {
        this.onmessage?.({ data: { type: 'progress', loaded: 8, total: 10 } });
        this.onmessage?.({ data: { type: 'progress', loaded: 2, total: 10 } });
        const vector = new Float32Array(CFG.dim);
        vector[0] = 1;
        this.onmessage?.({ data: { type: 'result', id: job.id, vectors: [vector] } });
      }
    }
    vi.resetModules();
    vi.stubGlobal('Worker', FakeWorker);
    try {
      const model = await import('./embed');
      expect(await model.embed([], 'query')).toEqual([]);
      expect(calls).toHaveLength(0);

      const seen: number[] = [];
      const stop = model.onEngineStatus((s) => seen.push(s.progress));
      await model.initEmbeddings();
      stop();
      expect(calls).toHaveLength(1);
      for (let i = 1; i < seen.length; i++) {
        expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1]);
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('computeClusters worker errors', () => {
  it('rejects pending jobs on worker failure instead of returning empty clusters', async () => {
    class FailingWorker {
      onmessage?: (event: { data: unknown }) => void;
      onerror?: () => void;
      onmessageerror?: () => void;
      terminate = vi.fn();
      postMessage() {
        queueMicrotask(() => this.onerror?.());
      }
    }
    vi.resetModules();
    vi.stubGlobal('Worker', FailingWorker);
    try {
      const { computeClusters } = await import('./cluster');
      const items = Array.from({ length: 201 }, (_, i) => ({
        id: `n${i}`,
        vector: new Float32Array(CFG.dim),
      }));
      await expect(computeClusters(items)).rejects.toThrow(/Clustering worker failed/);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
