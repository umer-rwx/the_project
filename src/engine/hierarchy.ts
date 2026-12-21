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

const MAX_DEPTH = 3;

function subtreeHeight(rootId: ID, childrenByParent: Map<ID, ID[]>): number {
  let height = 0;
  const stack: { id: ID; depth: number }[] = [{ id: rootId, depth: 0 }];
  const seen = new Set<ID>([rootId]);
  while (stack.length) {
    const current = stack.pop()!;
    height = Math.max(height, current.depth);
    for (const childId of childrenByParent.get(current.id) ?? []) {
      if (seen.has(childId)) continue;
      seen.add(childId);
      stack.push({ id: childId, depth: current.depth + 1 });
    }
  }
  return height;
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

  let parentDepth = 1;
  let cursor: Tag | undefined = parent;
  const seen = new Set<ID>([childId]);
  while (cursor && cursor.parentId) {
    if (seen.has(cursor.parentId)) return false;
    seen.add(cursor.parentId);
    parentDepth++;
    if (parentDepth >= MAX_DEPTH) return false;
    cursor = byId.get(cursor.parentId);
  }

  const childrenByParent = new Map<ID, ID[]>();
  for (const tag of tags) {
    if (!tag.parentId) continue;
    const list = childrenByParent.get(tag.parentId);
    if (list) list.push(tag.id);
    else childrenByParent.set(tag.parentId, [tag.id]);
  }
  return parentDepth + 1 + subtreeHeight(childId, childrenByParent) <= MAX_DEPTH;
}
