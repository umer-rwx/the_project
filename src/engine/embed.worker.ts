import { env, pipeline, type FeatureExtractionPipeline } from '@huggingface/transformers';
// The copy transformers.js itself installs, so the two versions always match.
import ortFactoryUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url';
import ortWasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';
import { CFG } from '../config';
import { normalise } from './vectors';

export interface EmbedRequest {
  id: number;
  kind: 'passage' | 'query';
  texts: string[];
}

export type EmbedReply =
  | { type: 'progress'; loaded: number; total: number }
  | { type: 'result'; id: number; vectors: Float32Array[] }
  | { type: 'error'; id: number; error: string };

const ctx = self as unknown as {
  postMessage: (message: EmbedReply, transfer?: Transferable[]) => void;
  onmessage: ((event: MessageEvent<EmbedRequest>) => void) | null;
};

const baseUrl = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
const localModelPath = `${baseUrl}models/`;
const defaultFetch = env.fetch;

function requestUrl(input: string | URL): string {
  return typeof input === 'string' ? input : input.toString();
}

function isLocalModelRequest(input: string | URL): boolean {
  try {
    return new URL(requestUrl(input), self.location.origin).pathname.startsWith(localModelPath);
  } catch {
    return false;
  }
}

function formatError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// Single WASM thread keeps the app working without cross-origin-isolation headers.
if (env.backends.onnx.wasm) {
  env.backends.onnx.wasm.numThreads = 1;
  // Without this the runtime is fetched from a CDN, which breaks offline use.
  env.backends.onnx.wasm.wasmPaths = { mjs: ortFactoryUrl, wasm: ortWasmUrl };
}
env.allowLocalModels = true;
env.localModelPath = localModelPath;
env.allowRemoteModels = false;
// Local models are served from public/models/; bypassing Cache API avoids replaying
// a poisoned SPA HTML fallback (<!doctype html>) stored under transformers-cache.
env.useBrowserCache = false;
// The service worker already stores the runtime.
env.useWasmCache = false;
env.fetch = async (input, init) => {
  if (!isLocalModelRequest(input)) {
    return defaultFetch(input, init);
  }
  const response = await defaultFetch(input, { ...init, cache: 'no-cache' });
  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.toLowerCase().includes('text/html')) {
    throw new Error(
      `Expected local model asset at "${requestUrl(input)}" but received HTML. Check public/models/ and clear any stale service worker or site cache.`,
    );
  }
  return response;
};

let extractor: FeatureExtractionPipeline | undefined;

async function ensureExtractor(): Promise<FeatureExtractionPipeline> {
  if (extractor) return extractor;
  const files = new Map<string, { loaded: number; total: number }>();
  extractor = await pipeline('feature-extraction', CFG.model, {
    dtype: 'q8',
    progress_callback: (p) => {
      const info = p as { file?: string; loaded?: number; total?: number };
      if (!info.total || info.loaded === undefined) return;
      if (info.file) {
        files.set(info.file, { loaded: info.loaded, total: info.total });
        let loaded = 0;
        let total = 0;
        for (const entry of files.values()) {
          loaded += Math.min(entry.loaded, entry.total);
          total += entry.total;
        }
        if (total > 0) ctx.postMessage({ type: 'progress', loaded, total });
      } else {
        ctx.postMessage({ type: 'progress', loaded: info.loaded, total: info.total });
      }
    },
  });
  return extractor;
}

ctx.onmessage = async ({ data: { id, texts } }) => {
  try {
    // The client submits one batch at a time and replaces failed workers.
    const model = await ensureExtractor();
    const output = await model(texts, { pooling: 'mean', normalize: true });
    const rows = output.tolist() as number[][];
    const vectors = rows.map(row => normalise(Float32Array.from(row)));
    ctx.postMessage({ type: 'result', id, vectors }, vectors.map(v => v.buffer));
  } catch (error) {
    ctx.postMessage({ type: 'error', id, error: formatError(error) });
  }
};
