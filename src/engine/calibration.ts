/**
 * Threshold calibration sweeps from README §9.4 step 3. Pure functions: the
 * eval page supplies metric callbacks over its own in-memory corpus, so no
 * seed data lives in the engine.
 */

export interface SweepPoint { threshold: number; value: number }
export interface SweepResult { chosen: number; points: SweepPoint[] }

function linspace(min: number, max: number, count: number): number[] {
  return Array.from({ length: count }, (_, i) => min + (i * (max - min)) / (count - 1));
}

/** Smallest threshold whose metric clears `target`; falls back to the last value. */
export function sweepSmallestMeeting(
  values: number[],
  metric: (threshold: number) => number,
  target: number,
): SweepResult {
  const points = values.map((threshold) => ({ threshold, value: metric(threshold) }));
  const chosen = points.find((point) => point.value >= target) ?? points[points.length - 1];
  return { chosen: chosen.threshold, points };
}

/** Threshold with the best metric; ties go to the smaller threshold. */
export function sweepBest(
  values: number[],
  metric: (threshold: number) => number,
): SweepResult {
  const points = values.map((threshold) => ({ threshold, value: metric(threshold) }));
  let best = points[0];
  for (const point of points.slice(1)) {
    if (point.value > best.value + 1e-9) best = point;
  }
  return { chosen: best.threshold, points };
}

export const SWEEP_RANGES = {
  suggest: { min: 0.35, max: 0.60, target: 0.60 },
  auto: { min: 0.55, max: 0.80, target: 0.90 },
  cutDist: { min: 0.45, max: 0.65 },
} as const;

export interface CalibrationInput {
  /** P@3 of suggestions for a given `tag.suggest` threshold. */
  pAt3: (threshold: number) => number;
  /** Confident-band precision for a given `tag.auto` threshold. */
  autoPrecision: (threshold: number) => number;
  /** ARI of flat clusters for a given `cluster.cutDist`. */
  ari: (threshold: number) => number;
}

export interface CalibrationResult {
  thresholds: { suggest: number; auto: number; cutDist: number };
  sweeps: { suggest: SweepResult; auto: SweepResult; cutDist: SweepResult };
}

export function calibrate(input: CalibrationInput): CalibrationResult {
  const r = SWEEP_RANGES;
  const suggest = sweepSmallestMeeting(
    linspace(r.suggest.min, r.suggest.max, 11), input.pAt3, r.suggest.target,
  );
  const auto = sweepSmallestMeeting(
    linspace(r.auto.min, r.auto.max, 11), input.autoPrecision, r.auto.target,
  );
  const cutDist = sweepBest(
    linspace(r.cutDist.min, r.cutDist.max, 11), input.ari,
  );
  return {
    thresholds: { suggest: suggest.chosen, auto: auto.chosen, cutDist: cutDist.chosen },
    sweeps: { suggest, auto, cutDist },
  };
}
