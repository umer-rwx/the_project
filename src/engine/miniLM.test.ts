import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { EmbedReply, EmbedRequest } from './embed.worker';
import { CFG } from '../config';

const workers: TestWorker[] = [];
class TestWorker {
  onmessage?: (event: { data: EmbedReply }) => void;
  onerror?: () => void;
  jobs: EmbedRequest[] = [];
  terminate = vi.fn();
  constructor() { workers.push(this); }
  postMessage(job: EmbedRequest) { this.jobs.push(job); }
  reply(data: EmbedReply) { this.onmessage?.({ data }); }
  succeed() {
    const job = this.jobs.at(-1)!;
    const vectors = job.texts.map(() => {
      const vector = new Float32Array(CFG.dim);
      vector[0] = 1;
      return vector;
    });
    this.reply({ type: 'result', id: job.id, vectors });
  }
}

beforeEach(() => {
  workers.length = 0;
  vi.resetModules();
  vi.useFakeTimers();
  vi.stubGlobal('Worker', TestWorker);
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

it('waits past five seconds and needs a real inference response to become ready', async () => {
  const model = await import('./embed');
  const warmup = model.initEmbeddings();
  workers[0].reply({ type: 'progress', loaded: 1, total: 1 });
  await vi.advanceTimersByTimeAsync(30_000);
  expect(model.engineStatus()).toMatchObject({ modelReady: false, queued: 1 });
  workers[0].succeed();
  await warmup;
  expect(model.engineStatus()).toMatchObject({ modelReady: true, queued: 0 });
});

it('rejects the entire queue on failure and ignores late messages after retry', async () => {
  const model = await import('./embed');
  const jobs = Promise.allSettled([model.initEmbeddings(), model.embed(['note'], 'passage')]);
  workers[0].reply({ type: 'error', id: workers[0].jobs[0].id, error: 'missing model' });
  expect((await jobs).map(job => job.status)).toEqual(['rejected', 'rejected']);
  expect(workers[0].terminate).toHaveBeenCalledOnce();
  expect(model.engineStatus()).toMatchObject({ modelReady: false, queued: 0 });
  const retry = model.initEmbeddings();
  workers[0].succeed();
  expect(model.engineStatus().modelReady).toBe(false);
  workers[1].succeed();
  await retry;
  expect(model.engineStatus().modelReady).toBe(true);
});

it('rejects malformed vectors instead of manufacturing a replacement', async () => {
  const model = await import('./embed');
  const warmup = model.initEmbeddings();
  workers[0].reply({ type: 'result', id: workers[0].jobs[0].id, vectors: [new Float32Array(1)] });
  await expect(warmup).rejects.toThrow('invalid embeddings');
  expect(model.engineStatus().modelReady).toBe(false);
});

it('serializes batches and resets readiness on a later worker crash', async () => {
  const model = await import('./embed');
  const job = model.embed(Array(18).fill('sample'), 'passage');
  expect(workers[0].jobs).toHaveLength(1);
  workers[0].succeed();
  expect(workers[0].jobs.map(batch => batch.texts.length)).toEqual([16, 2]);
  workers[0].succeed();
  expect(await job).toHaveLength(18);
  workers[0].onerror?.();
  expect(model.engineStatus().modelReady).toBe(false);
});
