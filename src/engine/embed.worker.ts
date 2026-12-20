import { env, pipeline, type FeatureExtractionPipeline } from '@huggingface/transformers';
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

env.backends.onnx.numThreads = 1;
env.allowLocalModels = true;
env.localModelPath = '/models/';
env.allowRemoteModels = false;

let extractor: FeatureExtractionPipeline | undefined;

ctx.onmessage = async ({ data: { id, texts } }) => {
  try {
    // The client submits one batch at a time and replaces failed workers.
    extractor ??= await pipeline('feature-extraction', CFG.model, {
      dtype: 'q8',
      progress_callback: (p) => {
        const info = p as { loaded?: number; total?: number };
        if (info.total && info.loaded !== undefined) {
          ctx.postMessage({ type: 'progress', loaded: info.loaded, total: info.total });
        }
      },
    });
    const output = await extractor(texts, { pooling: 'mean', normalize: true });
    const rows = output.tolist() as number[][];
    const vectors = rows.map(row => normalise(Float32Array.from(row)));
    ctx.postMessage({ type: 'result', id, vectors }, vectors.map(v => v.buffer));
  } catch (error) {
    ctx.postMessage({ type: 'error', id, error: String(error) });
  }
};
