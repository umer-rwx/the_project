import { env, pipeline, type FeatureExtractionPipeline } from '@huggingface/transformers';
import { CFG } from '../config';
import { fallbackEmbedding } from './hash-embed';
import { normalise } from './vectors';

export interface EmbedRequest {
  id: number;
  kind: 'passage' | 'query';
  texts: string[];
}

export interface EmbedReply {
  type: 'result';
  id: number;
  vectors: Float32Array[];
  fallback: boolean;
}

// A narrow view of the worker scope avoids pulling DOM/Worker lib types into
// the app's tsconfig.
const ctx = self as unknown as {
  postMessage: (message: unknown, transfer?: Transferable[]) => void;
  onmessage: ((event: MessageEvent<EmbedRequest>) => void) | null;
};

// Single WASM thread keeps the app working without cross-origin-isolation.
env.backends.onnx.numThreads = 1;
env.allowLocalModels = true;
env.localModelPath = '/models/';
// The q8 model files are bundled under public/models, so loading is fully
// local and works offline. A failure still falls back to the local embedder.
env.allowRemoteModels = false;

let extractor: FeatureExtractionPipeline | null = null;
let loadFailed = false;
let loading: Promise<FeatureExtractionPipeline | null> | null = null;

function ensureModel(): Promise<FeatureExtractionPipeline | null> {
  if (extractor) return Promise.resolve(extractor);
  if (loadFailed) return Promise.resolve(null);
  if (loading) return loading;

  loading = pipeline('feature-extraction', CFG.model, {
    dtype: 'q8',
    progress_callback: (p) => {
      const info = p as { status?: string; loaded?: number; total?: number; file?: string };
      ctx.postMessage({
        type: 'progress',
        loaded: info.loaded ?? 0,
        total: info.total ?? 1,
        file: info.file ?? '',
        status: info.status,
      });
    },
  })
    .then((pipe) => {
      extractor = pipe;
      ctx.postMessage({ type: 'ready', model: CFG.model });
      return pipe;
    })
    .catch((error: unknown) => {
      loadFailed = true;
      ctx.postMessage({ type: 'fallback', error: String(error) });
      return null;
    });

  return loading;
}

function toVectors(output: unknown): Float32Array[] {
  const raw = output as number[] | number[][];
  const rows = Array.isArray(raw[0]) ? (raw as number[][]) : [raw as number[]];
  return rows.map((row) => normalise(Float32Array.from(row.slice(0, CFG.dim))));
}

ctx.onmessage = async (event) => {
  const { id, texts } = event.data;
  try {
    const model = await ensureModel();
    if (!model) {
      const reply: EmbedReply = { type: 'result', id, vectors: texts.map(fallbackEmbedding), fallback: true };
      ctx.postMessage(reply);
      return;
    }
    const output = await model(texts, { pooling: 'mean', normalize: true });
    const vectors = toVectors(output.tolist());
    const reply: EmbedReply = { type: 'result', id, vectors, fallback: false };
    ctx.postMessage(reply, /* transferred buffers keep the copy cheap */ vectors.map((v) => v.buffer));
  } catch {
    // A model that fails at inference time is treated as unavailable.
    loadFailed = true;
    const reply: EmbedReply = { type: 'result', id, vectors: texts.map(fallbackEmbedding), fallback: true };
    ctx.postMessage(reply);
  }
};
