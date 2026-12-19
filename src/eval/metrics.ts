export const precisionAtK = (ranked: ID[], relevant: Set<ID>, k: number): number;
export const reciprocalRank = (ranked: ID[], relevant: Set<ID>): number;
export const hitAtK = (ranked: ID[], relevant: Set<ID>, k: number): 0 | 1;
export const charsToHit = (search: (q: string) => ID[], query: string, target: ID, k: number): number; // prefix length at which target enters top k
export const adjustedRand = (a: number[], b: number[]): number;
