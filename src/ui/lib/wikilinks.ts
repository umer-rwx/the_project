import type { Note } from '@/types'

type Target = Pick<Note, 'id' | 'title'>
export type LinkRange = { start: number; end: number; query: string }

export function linkTargets(notes: Target[], currentId: string, draftTitle: string) {
  const titles = new Map<string, Target>()
  const duplicates = new Set<string>()
  for (const note of notes) {
    const title = note.id === currentId ? draftTitle : note.title
    // The engine trims link text, but compares it to the untrimmed title.
    if (!title || title !== title.trim() || /[[\]\r\n]/.test(title)) continue
    const key = title.toLowerCase()
    if (titles.has(key)) duplicates.add(key)
    titles.set(key, note)
  }
  for (const key of duplicates) titles.delete(key)
  titles.delete(draftTitle.toLowerCase())
  return titles
}

export function linkMatches(targets: Map<string, Target>, query: string) {
  const needle = query.trim().toLowerCase()
  return [...targets.values()].filter(note => note.title.toLowerCase().includes(needle))
}

export function activeLink(body: string, caret: number): LinkRange | undefined {
  if (caret < 2) return
  const start = body.lastIndexOf('[[', caret - 2)
  if (start < 0) return
  const query = body.slice(start + 2, caret)
  if (/[[\]\n\r]/.test(query)) return
  const closing = /^[^[\]\r\n]*\]\]/.exec(body.slice(caret))
  const end = closing ? caret + closing[0].length : caret + Number(body[caret] === ']')
  return { start, end, query }
}

export function insertLink(body: string, title: string, caret: number, completion?: LinkRange) {
  const link = '[[' + title + ']]'
  let start = completion?.start ?? caret
  let end = completion?.end ?? caret
  if (!completion) {
    // A rail click inside a finished link should preserve that link.
    const enclosing = [...body.matchAll(/\[\[[^[\]\n]*\]\]/g)]
      .find(match => match.index < caret && caret < match.index + match[0].length)
    if (enclosing) {
      start = end = enclosing.index + enclosing[0].length
    } else {
      const partial = activeLink(body, caret)
      if (partial) {
        start = partial.start
        end = partial.end
      }
    }
  }
  return { body: body.slice(0, start) + link + body.slice(end), caret: start + link.length }
}

export function linksIn(body: string) {
  return [...body.matchAll(/\[\[([^[\]\n]*)\]\]/g)].map(match => ({
    start: match.index, end: match.index + match[0].length, name: match[1].trim().toLowerCase(),
  }))
}

export function linkKey(key: string, active: number, count: number) {
  if (key === 'Escape') return 'dismiss'
  if (!count) return
  if (key === 'Enter') return 'choose'
  if (key === 'ArrowDown') return (active + 1) % count
  if (key === 'ArrowUp') return (active + count - 1) % count
}
