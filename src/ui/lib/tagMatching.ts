import type { matchTagName } from '../../engine/api'
import type { Tag } from '../../types'
import { slugify } from '../../lib/text'

type Match = Awaited<ReturnType<typeof matchTagName>>
export type TagRow =
  | { kind: 'lexical' | 'similar'; tag: Tag; sim?: number }
  | { kind: 'create'; name: string }

export function tagRows(typed: string, matches: Match, assigned: Set<string>): TagRow[] {
  const name = slugify(typed)
  if (!name) return []
  const rows: TagRow[] = []
  const seen = new Set(assigned)
  let exact = false
  for (const tag of matches.lexical) {
    if (tag.name === name) exact = true
    if (seen.has(tag.id)) continue
    seen.add(tag.id)
    if (tag.name === name) rows.unshift({ kind: 'lexical', tag })
    else rows.push({ kind: 'lexical', tag })
  }
  for (const { tag, sim } of matches.similar) {
    if (tag.name === name) exact = true
    if (seen.has(tag.id)) continue
    seen.add(tag.id)
    rows.push({ kind: 'similar', tag, sim })
  }
  if (!exact) rows.push({ kind: 'create', name })
  return rows
}

export function scheduleMatch(
  lookup: typeof matchTagName, typed: string,
  publish: (matches: Match) => void, fail: (error: unknown) => void,
) {
  let cancelled = false
  const timer = setTimeout(() => {
    void lookup(typed).then(matches => {
      if (!cancelled) publish(matches)
    }).catch(error => {
      if (!cancelled) fail(error)
    })
  }, 100)
  return () => {
    cancelled = true
    clearTimeout(timer)
  }
}
