import type { ID } from '../types';

/** Fraction of the top k ranked results that are relevant. */
export const precisionAtK = (
  ranked: ID[],
  relevant: Set<ID>,
  k: number,
): number => {
  const top = ranked.slice(0, k);
  if (top.length === 0) return 0;
  return top.filter((id) => relevant.has(id)).length / top.length;
};

/** Reciprocal rank of the first relevant result (0 when there is none). */
export const reciprocalRank = (ranked: ID[], relevant: Set<ID>): number => {
  const index = ranked.findIndex((id) => relevant.has(id));
  return index === -1 ? 0 : 1 / (index + 1);
};

/** 1 when any relevant item appears in the top k. */
export const hitAtK = (ranked: ID[], relevant: Set<ID>, k: number): 0 | 1 =>
  ranked.slice(0, k).some((id) => relevant.has(id)) ? 1 : 0;

/**
 * Number of characters of the query needed before the target enters the top k.
 * Queries are typed word by word; if it never happens, length + 1 is returned.
 */
export const charsToHit = (
  search: (q: string) => ID[],
  query: string,
  target: ID,
  k: number,
): number => {
  const words = query.trim().split(/\s+/).filter(Boolean);
  for (let n = 1; n <= words.length; n++) {
    const prefix = words.slice(0, n).join(' ');
    if (search(prefix).slice(0, k).includes(target)) return prefix.length;
  }
  return query.length + 1;
};

/** Adjusted Rand Index between two partitions given as parallel label arrays. */
export const adjustedRand = (a: number[], b: number[]): number => {
  const n = a.length;
  if (n === 0 || a.length !== b.length) return 0;

  const pairs = new Map<string, number>();
  const countA = new Map<number, number>();
  const countB = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    const key = `${a[i]}:${b[i]}`;
    pairs.set(key, (pairs.get(key) ?? 0) + 1);
    countA.set(a[i], (countA.get(a[i]) ?? 0) + 1);
    countB.set(b[i], (countB.get(b[i]) ?? 0) + 1);
  }

  const comb = (x: number) => (x * (x - 1)) / 2;
  let sumPairs = 0;
  for (const v of pairs.values()) sumPairs += comb(v);
  let sumA = 0;
  for (const v of countA.values()) sumA += comb(v);
  let sumB = 0;
  for (const v of countB.values()) sumB += comb(v);

  const total = comb(n);
  if (total === 0) return 1;
  const expected = (sumA * sumB) / total;
  const max = (sumA + sumB) / 2;
  if (max === expected) return 0;
  return (sumPairs - expected) / (max - expected);
};
