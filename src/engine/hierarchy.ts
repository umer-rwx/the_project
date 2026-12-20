import type { ID, Tag } from '../types';

type TagLink = { id: ID; parentId: ID | null };

/** Expand a set of tag ids to include every descendant (README §5.10). */
export function descendantIds(tagIds: ID[], tags: TagLink[]): Set<ID> {
  const result = new Set<ID>(tagIds);
  let changed = true;
  while (changed) {
    changed = false;
    for (const tag of tags) {
      if (tag.parentId && result.has(tag.parentId) && !result.has(tag.id)) {
        result.add(tag.id);
        changed = true;
      }
    }
  }
  return result;
}

/**
 * True when setting `parentId` on `child` keeps the tree acyclic and at most
 * three levels deep (README §5.10).
 */
export function validParent(childId: ID, parentId: ID, tags: Tag[]): boolean {
  if (childId === parentId) return false;
  const byId = new Map(tags.map((tag) => [tag.id, tag]));
  const child = byId.get(childId);
  const parent = byId.get(parentId);
  if (!child || !parent) return false;
  let depth = 1;
  let cursor: Tag | undefined = parent;
  const seen = new Set<ID>([childId]);
  while (cursor && cursor.parentId) {
    if (seen.has(cursor.parentId)) return false;
    seen.add(cursor.parentId);
    depth++;
    if (depth >= 3) return false;
    cursor = byId.get(cursor.parentId);
  }
  return depth < 3;
}
