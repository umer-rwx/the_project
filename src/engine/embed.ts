import { CFG } from '../config';
import type { EmbedReply, EmbedRequest } from './embed.worker';

export interface EngineStatus {
  modelReady: boolean;
  progress: number;
  queued: number;
}

interface Job extends EmbedRequest {
  resolve: (vectors: Float32Array[]) => void;
  reject: (error: Error) => void;
}

const BATCH_SIZE = 16;

let status: EngineStatus = { modelReady: false, progress: 0, queued: 0 };
const listeners = new Set<(s: EngineStatus) => void>();
const queue: Job[] = [];
let worker: Worker | undefined;
let active: Job | undefined;
let nextId = 0;
let warmup: Promise<Float32Array[]> | undefined;

export function engineStatus(): EngineStatus {
  return { ...status };
}

export function onEngineStatus(cb: (s: EngineStatus) => void): () => void {
  listeners.add(cb);
  cb(engineStatus());
  return () => listeners.delete(cb);
}

function publish(patch: Partial<EngineStatus> = {}) {
  status = { ...status, ...patch, queued: queue.length + Number(!!active) };
  for (const cb of listeners) cb(engineStatus());
}

function fail(error: Error) {
  worker?.terminate();
  worker = undefined;
  warmup = undefined;
  active?.reject(error);
  active = undefined;
  for (const job of queue.splice(0)) job.reject(error);
  publish({ modelReady: false, progress: 0 });
}

function isValidVector(vector: Float32Array): boolean {
  return vector.length === CFG.dim
    && vector.every(Number.isFinite)
    && vector.some(value => value !== 0);
}

function receive(data: EmbedReply) {
  if (!active) return;
  if (data.type === 'progress') {
    if (!status.modelReady && data.total > 0) {
      const ratio = Math.min(1, Math.max(0, data.loaded / data.total));
      publish({ progress: Math.max(status.progress, ratio) });
    }
    return;
  }
  if (data.id !== active.id) return;
  if (data.type === 'error') {
    fail(new Error('MiniLM inference failed: ' + data.error));
    return;
  }
  if (data.vectors.length !== active.texts.length || data.vectors.some(vector => !isValidVector(vector))) {
    fail(new Error('MiniLM returned invalid embeddings'));
    return;
  }
  // Loading the model files alone does not prove inference works.
  active.resolve(data.vectors);
  active = undefined;
  publish({ modelReady: true, progress: 1 });
  pump();
}

function ensureWorker(): Worker {
  if (worker) return worker;
  const instance = new Worker(new URL('./embed.worker.ts', import.meta.url), { type: 'module' });
  worker = instance;
  instance.onmessage = (event: MessageEvent<EmbedReply>) => {
    if (worker === instance) receive(event.data);
  };
  instance.onerror = instance.onmessageerror = () => {
    if (worker === instance) fail(new Error('MiniLM worker failed'));
  };
  return instance;
}

function pump() {
  if (active || !queue.length) return;
  active = queue.shift()!;
  try {
    const { id, kind, texts } = active;
    ensureWorker().postMessage({ id, kind, texts } satisfies EmbedRequest);
  } catch (error) {
    fail(error instanceof Error ? error : new Error(String(error)));
  }
}

export async function embed(texts: string[], kind: EmbedRequest['kind']): Promise<Float32Array[]> {
  if (texts.length === 0) return [];
  const batches: Promise<Float32Array[]>[] = [];
  for (let at = 0; at < texts.length; at += BATCH_SIZE) {
    batches.push(new Promise((resolve, reject) => {
      queue.push({ id: ++nextId, kind, texts: texts.slice(at, at + BATCH_SIZE), resolve, reject });
    }));
  }
  publish();
  pump();
  return (await Promise.all(batches)).flat();
}

export function initEmbeddings(): Promise<Float32Array[]> {
  if (!warmup) {
    // Also clear a synchronous worker-construction failure after assignment.
    warmup = embed(['hello'], 'query').catch(error => {
      warmup = undefined;
      throw error;
    });
  }
  return warmup;
}
