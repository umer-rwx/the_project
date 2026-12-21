import { describe, expect, it } from 'vitest';
import { adjustedRand, charsToHit, hitAtK, precisionAtK, reciprocalRank } from './metrics';

const relevant = new Set(['a', 'b']);

describe('precisionAtK', () => {
  it('counts relevant results in the top k', () => {
    expect(precisionAtK(['a', 'x', 'b', 'y'], relevant, 3)).toBeCloseTo(2 / 3);
    expect(precisionAtK(['x', 'y', 'a'], relevant, 2)).toBe(0);
  });
  it('treats missing results as misses', () => {
    expect(precisionAtK(['a'], relevant, 5)).toBe(0.2);
    expect(precisionAtK([], relevant, 5)).toBe(0);
  });
});

describe('reciprocalRank and hitAtK', () => {
  it('uses one-based ranks of the first relevant result', () => {
    expect(reciprocalRank(['a', 'b'], relevant)).toBe(1);
    expect(reciprocalRank(['x', 'y', 'b'], relevant)).toBeCloseTo(1 / 3);
    expect(reciprocalRank(['x'], relevant)).toBe(0);
  });
  it('includes rank k and excludes rank k + 1', () => {
    expect(hitAtK(['x', 'y', 'a'], relevant, 3)).toBe(1);
    expect(hitAtK(['x', 'y', 'a'], relevant, 2)).toBe(0);
  });
});

describe('charsToHit', () => {
  it('returns the length of the first word prefix that finds the target', () => {
    const search = (q: string) => (q.includes('threads') ? ['t'] : ['x']);
    expect(charsToHit(search, 'where threads wait', 't', 3)).toBe('where threads'.length);
  });
  it('returns length + 1 when the target is never found', () => {
    expect(charsToHit(() => ['x'], 'abc def', 't', 3)).toBe(8);
  });
});

describe('adjustedRand', () => {
  it('is 1 for the same partition under different labels', () => {
    expect(adjustedRand([0, 0, 1, 1, 2], [5, 5, 9, 9, 7])).toBeCloseTo(1);
  });
  it('matches a hand-computed value', () => {
    // Pair counts: index 2, sums 6 and 3 over 15 pairs -> (2 - 1.2) / (4.5 - 1.2).
    expect(adjustedRand([0, 0, 0, 1, 1, 1], [0, 0, 1, 1, 2, 2])).toBeCloseTo(0.8 / 3.3);
  });
  it('is 0 when one side puts everything together', () => {
    expect(adjustedRand([0, 0, 0, 0], [0, 0, 1, 1])).toBe(0);
  });
});
