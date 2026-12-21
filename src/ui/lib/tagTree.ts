import type { NoteTag, Tag } from '@/types'
import type { Proposal } from '@/engine/api'

// Remove this guard only once deleteTag can remove rejections by tagId
// and a failed merge cannot leave the memberships partially moved.
export const mergeBlocker: string = 'Merging is unavailable because the database cannot safely remove the old tag.'

export type TagReview = Exclude<Proposal, { kind: 'new-tag' }>
export type TagNode = {
  tag: Tag
  children: TagNode[]
  direct: Set<string>
  notes: Set<string>
  invalid: boolean
}
export type TagTreeData = ReturnType<typeof buildTagTree>

// Only display complete paths that fit the README's three levels. Invalid
// records remain searchable at the root, without changing stored relationships.
export function buildTagTree(tags: Tag[], rows: Pick<NoteTag, 'tagId' | 'noteId'>[]) {
  const nodes = new Map<string, TagNode>()
  for (const tag of tags) {
    nodes.set(tag.id, { tag, children: [], direct: new Set(), notes: new Set(), invalid: false })
  }
  for (const row of rows) nodes.get(row.tagId)?.direct.add(row.noteId)

  const roots: TagNode[] = []
  for (const node of [...nodes.values()].sort((a, b) => a.tag.name.localeCompare(b.tag.name))) {
    const path = [node]
    let parent = node.tag.parentId
    while (parent !== null) {
      const next = nodes.get(parent)
      if (!next || path.includes(next) || path.length === 3) {
        node.invalid = true
        path.length = 1
        break
      }
      path.push(next)
      parent = next.tag.parentId
    }
    const siblings = path[1]?.children ?? roots
    siblings.push(node)
    for (const ancestor of path) {
      for (const id of node.direct) ancestor.notes.add(id)
    }
  }
  return { roots, nodes }
}

export function reviewIds(item: TagReview) {
  return item.kind === 'merge'
    ? [item.dropTagId, item.keepTagId] as const
    : [item.childTagId, item.parentTagId] as const
}

export function reviewProblem(item: TagReview, tree: TagTreeData) {
  const [from, to] = reviewIds(item)
  const source = tree.nodes.get(from)
  const target = tree.nodes.get(to)
  if (!source || !target || from === to) return 'These tags are no longer available for review.'
  if (source.invalid || target.invalid) return 'Repair the invalid tag hierarchy before accepting.'
  if (item.kind === 'merge') {
    if ([...tree.nodes.values()].some(node => node.tag.parentId === from)) {
      return 'Cannot merge away a parent tag. Its children would lose their parent.'
    }
    return ''
  }
  if (source.tag.parentId !== null) return 'This tag already has a parent.'
  // Preview the whole subtree. A move that fits the child alone may leave a
  // grandchild outside the supported display depth.
  const tags = [...tree.nodes.values()].map(({ tag }) =>
    tag.id === from ? { ...tag, parentId: to } : tag)
  const preview = buildTagTree(tags, [])
  for (const node of preview.nodes.values()) {
    if (node.invalid && !tree.nodes.get(node.tag.id)?.invalid) {
      return 'This relationship would create a cycle or exceed three levels.'
    }
  }
  return ''
}
