import type { search, SearchMode, SearchResult, SearchHit } from '../../engine/api'
import { slugify } from '../../lib/text'
import type { Tag } from '../../types'

export function effectiveMode(mode: SearchMode, ready: boolean, text: string): SearchMode {
  return ready && text ? mode : 'keyword'
}

export function splitQuery(query: string) {
  const tokens = query.trim().split(/\s+/)
  const filters = new Set<string>()
  while (tokens[0]?.startsWith('#')) {
    const name = slugify(tokens.shift()!.slice(1))
    if (name) filters.add(name)
  }
  return { filters: [...filters], text: tokens.join(' ') }
}

export function toggleFilter(query: string, name: string) {
  const { filters, text } = splitQuery(query)
  const next = filters.includes(name) ? filters.filter(item => item !== name) : [...filters, name]
  return [...next.map(item => '#' + item), text].join(' ').trimEnd()
}

// The current engine returns a union. Enforce AND across the returned
// candidates, treating a descendant as a match for its ancestors.
export function filterHits(hits: SearchHit[], filters: string[], tags: Tag[]) {
  if (filters.length < 2) return hits
  const byId = new Map(tags.map(tag => [tag.id, tag]))
  return hits.filter(hit => {
    const names = new Set<string>()
    for (const id of hit.matchedTagIds) {
      let tag = byId.get(id)
      while (tag && !names.has(tag.name)) {
        names.add(tag.name)
        tag = tag.parentId ? byId.get(tag.parentId) : undefined
      }
    }
    return filters.every(name => names.has(name))
  }).slice(0, 20)
}

export function scheduleSearch(
  run: typeof search, query: string, mode: SearchMode, seq: number,
  publish: (result: SearchResult, preview: boolean) => void,
  fail: (error: unknown) => void,
) {
  let finished = false
  const limit = splitQuery(query).filters.length > 1 ? 500 : 20
  async function request(target: SearchMode) {
    const preview = target !== mode
    try {
      const result = await run(query, { mode: target, limit, useTags: true }, seq)
      if (finished || result.seq !== seq) return
      finished = !preview
      publish(result, preview)
    } catch (error) {
      if (finished || preview) return
      finished = true
      fail(error)
    }
  }
  const timer = setTimeout(() => {
    void request('keyword')
    if (mode !== 'keyword') void request(mode)
  }, 120)
  return () => {
    finished = true
    clearTimeout(timer)
  }
}
