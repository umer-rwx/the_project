/** Group items by a key into arrays while preserving encounter order. */
export function groupList<T, K, V = T>(
  items: readonly T[],
  keyOf: (item: T) => K,
  valueOf: (item: T) => V = (item) => item as unknown as V,
): Map<K, V[]> {
  const result = new Map<K, V[]>();
  for (const item of items) {
    const key = keyOf(item);
    const list = result.get(key);
    const value = valueOf(item);
    if (list) list.push(value);
    else result.set(key, [value]);
  }
  return result;
}

/** Group items by a key into sets. */
export function groupSet<T, K, V = T>(
  items: readonly T[],
  keyOf: (item: T) => K,
  valueOf: (item: T) => V = (item) => item as unknown as V,
): Map<K, Set<V>> {
  const result = new Map<K, Set<V>>();
  for (const item of items) {
    const key = keyOf(item);
    const set = result.get(key);
    const value = valueOf(item);
    if (set) set.add(value);
    else result.set(key, new Set([value]));
  }
  return result;
}
