/** Latency targets from README §1. */
export const LATENCY_TARGETS = { searchMs: 150, suggestionsMs: 100 } as const;

export interface Latency { median: number; p95: number; runs: number }

export function measureLatency(samples: number[]): Latency {
  if (samples.length === 0) return { median: 0, p95: 0, runs: 0 };
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    median: sorted[Math.floor(sorted.length / 2)],
    p95: sorted[Math.min(sorted.length - 1, Math.ceil(0.95 * sorted.length) - 1)],
    runs: sorted.length,
  };
}

/** Time an async operation over `runs` calls, discarding the first warm-up. */
export async function timeOperation(
  operation: () => Promise<unknown> | unknown,
  runs = 30,
): Promise<Latency> {
  await operation();
  const samples: number[] = [];
  for (let i = 0; i < runs; i++) {
    const start = performance.now();
    await operation();
    samples.push(performance.now() - start);
  }
  return measureLatency(samples);
}
