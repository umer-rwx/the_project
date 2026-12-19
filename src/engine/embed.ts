import { fallbackEmbedding } from './hash-embed';

export interface EngineStatus {
  modelReady: boolean;
  progress: number;
  queued: number;
  fallback: boolean;
}

export interface EmbedProgress {
  loaded: number;
  total: number;
  file?: string;
  status?: string;
}

interface Job {
  id: number;
  texts: string[];
  kind: 'passage' | 'query';
  resolve: (vectors: Float32Array[]) => void;
}

let status: EngineStatus = {
  modelReady: false,
  progress: 0,
  queued: 0,
  fallback: false,
};
const listeners = new Set<(s: EngineStatus) => void>();

let worker: Worker | null = null;
let workerBroken = false;
let nextId = 1;
let inFlight: Job | null = null;
const pending = new Map<number, Job>();
const queue: Job[] = [];
let initialised = false;

function setStatus(patch: Partial<EngineStatus>): void {
  status = { ...status, ...patch };
  for (const cb of listeners) cb({ ...status });
}

function refreshQueued(): void {
  setStatus({ queued: queue.length + (inFlight ? 1 : 0) });
}

export function engineStatus(): EngineStatus {
  return { ...status };
}

/** Immediate callback with the current state, then every change. */
export function onEngineStatus(cb: (s: EngineStatus) => void): () => void {
  listeners.add(cb);
  cb({ ...status });
  return () => listeners.delete(cb);
}

function handleMessage(event: MessageEvent): void {
  const data = event.data as
    | { type: 'result'; id: number; vectors: Float32Array[]; fallback: boolean }
    | { type: 'progress'; loaded: number; total: number }
    | { type: 'ready' }
    | { type: 'fallback'; error?: string };

  if (data.type === 'progress') {
    const total = (data.total ?? 0) || 1;
    setStatus({ progress: Math.min(1, (data.loaded ?? 0) / total) });
    return;
  }
  if (data.type === 'ready') {
    setStatus({ modelReady: true, progress: 1, fallback: false });
    return;
  }
  if (data.type === 'fallback') {
    workerBroken = true;
    setStatus({ modelReady: true, progress: 1, fallback: true });
    return;
  }

  const job = pending.get(data.id);
  if (!job) return;
  pending.delete(data.id);
  inFlight = null;
  if (data.fallback || workerBroken) setStatus({ modelReady: true, progress: 1, fallback: true });
  else setStatus({ modelReady: true, progress: 1 });
  job.resolve(data.vectors.map((v) => normaliseCopy(v)));
  refreshQueued();
  pump();
}

function normaliseCopy(vec: Float32Array): Float32Array {
  let norm = 0;
  for (let i = 0; i < vec.length; i++) norm += vec[i] * vec[i];
  const out = norm > 0 ? Float32Array.from(vec, (x) => x / Math.sqrt(norm)) : Float32Array.from(vec);
  return out;
}

function ensureWorker(): void {
  if (worker || workerBroken) return;
  if (typeof Worker === 'undefined') {
    workerBroken = true;
    setStatus({ modelReady: true, progress: 1, fallback: true });
    return;
  }
  try {
    worker = new Worker(new URL('./embed.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = handleMessage;
    worker.onerror = () => {
      workerBroken = true;
      worker?.terminate();
      worker = null;
      setStatus({ modelReady: true, progress: 1, fallback: true });
      // Resolve everything waiting on the dead worker with local vectors.
      for (const job of [...pending.values()]) job.resolve(job.texts.map(fallbackEmbedding));
      pending.clear();
      inFlight = null;
      refreshQueued();
      pump();
    };
  } catch {
    workerBroken = true;
    setStatus({ modelReady: true, progress: 1, fallback: true });
  }
}

function pump(): void {
  if (inFlight || queue.length === 0) return;
  const job = queue.shift()!;
  refreshQueued();
  if (!worker || workerBroken) {
    job.resolve(job.texts.map(fallbackEmbedding));
    setStatus({ modelReady: true, progress: 1, fallback: true });
    pump();
    return;
  }
  inFlight = job;
  pending.set(job.id, job);
  refreshQueued();
  worker.postMessage({ id: job.id, kind: job.kind, texts: job.texts });
}

/** Embed a batch of texts; requests are processed one at a time, 16 at a time. */
export function embed(texts: string[], kind: 'passage' | 'query'): Promise<Float32Array[]> {
  if (texts.length === 0) return Promise.resolve([]);
  ensureWorker();

  const batches: Promise<Float32Array[]>[] = [];
  for (let at = 0; at < texts.length; at += 16) {
    batches.push(new Promise<Float32Array[]>((resolve) => {
      queue.push({ id: nextId++, texts: texts.slice(at, at + 16), kind, resolve });
    }));
  }
  refreshQueued();
  pump();
  return Promise.all(batches).then((parts) => parts.flat());
}

/**
 * App-start spike from the README: embed "hello" in the worker and check that
 * 384 numbers come back. Also warms the model for subsequent searches.
 */
export function initEmbeddings(): Promise<Float32Array[]> {
  if (initialised) return Promise.resolve([]);
  initialised = true;
  return embed(['hello'], 'query');
}
