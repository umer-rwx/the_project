import { fallbackEmbedding } from './hash-embed';

export interface EngineStatus {
  modelReady: boolean;
  progress: number;
  queued: number;
  fallback: boolean;
}

/** A stalled model download must never block indexing or search. */
const MODEL_TIMEOUT_MS = 5_000;

type EmbedSource = 'model' | 'hash';
export interface EmbeddedBatch { vectors: Float32Array[]; source: EmbedSource }

interface Job {
  id: number;
  texts: string[];
  kind: 'passage' | 'query';
  resolve: (vectors: Float32Array[], source: EmbedSource) => void;
}

let status: EngineStatus = {
  modelReady: false,
  progress: 0,
  queued: 0,
  fallback: false,
};
const listeners = new Set<(s: EngineStatus) => void>();
const upgradeListeners = new Set<() => void>();

let worker: Worker | null = null;
let fallbackMode = false;
let lastFallback = false;   // source of the most recently settled embedding
let upgraded = false;
let nextId = 1;
let inFlight: Job | null = null;
let jobTimer: ReturnType<typeof setTimeout> | null = null;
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

/**
 * Which embedder produced the most recently settled vectors. Stored chunks are
 * tagged with this so a chunk made by the offline hasher can be re-embedded
 * once the real model is available (including on a fresh page load).
 */
export function embedSource(): 'model' | 'hash' {
  return fallbackMode || lastFallback ? 'hash' : 'model';
}

/** Immediate callback with the current state, then every change. */
export function onEngineStatus(cb: (s: EngineStatus) => void): () => void {
  listeners.add(cb);
  cb({ ...status });
  return () => listeners.delete(cb);
}

/** Called when the real model becomes available after fallback indexing. */
export function onModelUpgrade(cb: () => void): () => void {
  upgradeListeners.add(cb);
  if (status.modelReady && !status.fallback) cb();
  return () => upgradeListeners.delete(cb);
}

function normaliseCopy(vec: Float32Array): Float32Array {
  let norm = 0;
  for (let i = 0; i < vec.length; i++) norm += vec[i] * vec[i];
  return norm > 0 ? Float32Array.from(vec, (x) => x / Math.sqrt(norm)) : Float32Array.from(vec);
}

function clearTimer(): void {
  if (jobTimer !== null) clearTimeout(jobTimer);
  jobTimer = null;
}

/** Resolve a job, whether it came from the worker, a timeout or the fallback. */
function settle(job: Job, vectors: Float32Array[], source: EmbedSource): void {
  pending.delete(job.id);
  if (inFlight?.id === job.id) {
    inFlight = null;
    clearTimer();
  }
  job.resolve(vectors.map(normaliseCopy), source);
}

function enterFallbackMode(reason?: string): void {
  void reason;
  if (!fallbackMode) {
    fallbackMode = true;
    lastFallback = true;
    setStatus({ modelReady: true, progress: 1, fallback: true });
  }
  // Anything still waiting on the worker is resolved locally so indexNote
  // can finish and semantic search has vectors to search over.
  for (const job of [...pending.values()]) settle(job, job.texts.map(fallbackEmbedding), 'hash');
  refreshQueued();
  pump();
}

function handleMessage(event: MessageEvent): void {
  const data = event.data as
    | { type: 'result'; id: number; vectors: Float32Array[]; fallback: boolean }
    | { type: 'progress'; loaded: number; total: number }
    | { type: 'ready' }
    | { type: 'fallback'; error?: string };

  if (data.type === 'progress') {
    const total = data.total || 1;
    setStatus({ progress: Math.min(1, data.loaded / total) });
    return;
  }
  if (data.type === 'ready') {
    lastFallback = false;
    setStatus({ modelReady: true, progress: 1, fallback: false });
    if (fallbackMode && !upgraded) {
      upgraded = true;
      fallbackMode = false;
      // Re-embed stored chunks with the real model; query vectors switch over
      // immediately. Only happens once per session.
      for (const cb of upgradeListeners) cb();
    }
    return;
  }
  if (data.type === 'fallback') {
    enterFallbackMode(data.error);
    return;
  }

  const job = pending.get(data.id);
  if (!job) return;
  lastFallback = data.fallback || fallbackMode;
  settle(job, data.vectors, lastFallback ? 'hash' : 'model');
  setStatus({ modelReady: true, progress: 1, fallback: data.fallback || fallbackMode });
  refreshQueued();
  pump();
}

function ensureWorker(): void {
  if (worker || fallbackMode) return;
  if (typeof Worker === 'undefined') {
    enterFallbackMode('no Worker in this environment');
    return;
  }
  try {
    worker = new Worker(new URL('./embed.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = handleMessage;
    worker.onerror = () => {
      enterFallbackMode('worker error');
      worker?.terminate();
      worker = null;
    };
  } catch {
    enterFallbackMode('worker construction failed');
  }
}

function pump(): void {
  while (!inFlight && queue.length > 0) {
    const job = queue.shift()!;
    if (fallbackMode || !worker) {
      fallbackMode = true;
      lastFallback = true;
      setStatus({ modelReady: true, progress: 1, fallback: true });
      settle(job, job.texts.map(fallbackEmbedding), 'hash');
      refreshQueued();
      continue;
    }
    inFlight = job;
    pending.set(job.id, job);
    refreshQueued();
    clearTimer();
    jobTimer = setTimeout(() => {
      if (inFlight?.id === job.id) enterFallbackMode('model load timed out');
    }, MODEL_TIMEOUT_MS);
    worker.postMessage({ id: job.id, kind: job.kind, texts: job.texts });
  }
}

/** Embed a batch, reporting which embedder actually produced the vectors. */
export function embedWithSource(texts: string[], kind: 'passage' | 'query'): Promise<EmbeddedBatch> {
  if (texts.length === 0) return Promise.resolve({ vectors: [], source: embedSource() });
  ensureWorker();

  const batches: Promise<EmbeddedBatch>[] = [];
  for (let at = 0; at < texts.length; at += 16) {
    batches.push(new Promise<EmbeddedBatch>((resolve) => {
      queue.push({
        id: nextId++, texts: texts.slice(at, at + 16), kind,
        resolve: (vectors, source) => resolve({ vectors, source }),
      });
    }));
  }
  refreshQueued();
  pump();
  return Promise.all(batches).then((parts) => ({
    vectors: parts.flatMap((part) => part.vectors),
    source: parts.some((part) => part.source === 'hash') ? 'hash' : 'model',
  }));
}

/** Embed a batch of texts; requests are processed one at a time, 16 at a time. */
export function embed(texts: string[], kind: 'passage' | 'query'): Promise<Float32Array[]> {
  return embedWithSource(texts, kind).then((batch) => batch.vectors);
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
