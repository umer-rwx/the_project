import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Related } from '@/engine/api'
import { editorSession } from './editorSession'
import { activeLink, insertLink, linkKey, linkMatches, linksIn, linkTargets } from './wikilinks'
import { openRelated, requestRelated } from './relatedNotes'

const targets = linkTargets([
  { id: 'a', title: 'Draft' }, { id: 'b', title: 'OS Lab' }, { id: 'c', title: 'Lab journal' },
  { id: 'd', title: 'Math' }, { id: 'e', title: 'MATH' }, { id: 'f', title: '' },
], 'a', 'Draft')

describe('wikilink editing', () => {
  it('matches partial titles case-insensitively and excludes self, blank and ambiguous titles', () => {
    expect(activeLink('before [[', 9)?.query).toBe('')
    expect(linkMatches(targets, 'LaB').map(note => note.id)).toEqual(['b', 'c'])
    expect(linkMatches(targets, '').map(note => note.id)).toEqual(['b', 'c'])
    expect(activeLink('[[OS Lab]]', 10)).toBeUndefined()
    expect(activeLink('[[old\ntext', 10)).toBeUndefined()
  })

  it('completes in the middle of a line without consuming unrelated words or the next link', () => {
    const body = 'abc [[os more [[Other]]'
    expect(insertLink(body, 'OS Lab', 8, activeLink(body, 8)))
      .toEqual({ body: 'abc [[OS Lab]] more [[Other]]', caret: 14 })
  })

  it('replaces an existing token or partial closing bracket exactly once', () => {
    for (const body of ['[[olD link]] tail', '[[ol] tail', '[[ol]] tail']) {
      expect(insertLink(body, 'New', 4, activeLink(body, 4))).toEqual({ body: '[[New]] tail', caret: 7 })
    }
  })

  it('inserts from Related at the cursor, preserving a finished link and completing an open one', () => {
    expect(insertLink('ab cd', 'OS Lab', 2)).toEqual({ body: 'ab[[OS Lab]] cd', caret: 12 })
    expect(insertLink('[[Old]] end', 'Next', 3).body).toBe('[[Old]][[Next]] end')
    expect(insertLink('[[pa tail', 'Next', 4).body).toBe('[[Next]] tail')
  })

  it('identifies unresolved ranges without modifying saved text', () => {
    const text = '[[os LAB]] and [[missing]]'
    const unknown = linksIn(text).filter(link => !targets.has(link.name))
    expect(unknown).toHaveLength(1)
    expect(text.slice(unknown[0].start, unknown[0].end)).toBe('[[missing]]')
  })

  it('wraps keyboard navigation and leaves Enter alone without a match', () => {
    expect(linkKey('ArrowUp', 0, 2)).toBe(1)
    expect(linkKey('ArrowDown', 1, 2)).toBe(0)
    expect(linkKey('Enter', 0, 2)).toBe('choose')
    expect(linkKey('Escape', 0, 0)).toBe('dismiss')
    expect(linkKey('Enter', 0, 0)).toBeUndefined()
    expect(linkKey('Backspace', 0, 2)).toBeUndefined()
  })
})

const hit: Related = { noteId: 'b', sim: 0.87, sharedTagIds: ['os'], linked: false }

describe('related notes and editor sessions', () => {
  afterEach(() => { vi.useRealTimers() })

  it('requests five neighbours and preserves similarity, shared tags and order', async () => {
    const read = vi.fn(async () => [hit, { ...hit, noteId: 'a' }])
    const show = vi.fn()
    requestRelated('a', read, () => true, show, vi.fn())
    await Promise.resolve()
    expect(read).toHaveBeenCalledWith('a', 5)
    expect(show).toHaveBeenCalledWith([hit])
  })

  it('ignores obsolete results and errors after switching notes', async () => {
    const show = vi.fn()
    const fail = vi.fn()
    const cancel = requestRelated('a', async () => [hit], () => true, show, fail)
    cancel()
    const cancelFailure = requestRelated('a', async () => { throw Error('late') }, () => true, show, fail)
    cancelFailure()
    await Promise.resolve()
    await Promise.resolve()
    expect(show).not.toHaveBeenCalled()
    expect(fail).not.toHaveBeenCalled()
  })

  it('logs the one-based rank and opens the target even when logging fails', async () => {
    const navigate = vi.fn()
    const report = vi.fn()
    const log = vi.fn(async () => { throw Error('storage') })
    openRelated('a', 'b', 2, log, navigate, report)
    expect(navigate).toHaveBeenCalledWith('/n/b')
    expect(log).toHaveBeenCalledWith('related_open', { from: 'a', to: 'b', rank: 2 })
    await Promise.resolve()
    expect(report).toHaveBeenCalledOnce()
  })

  it('invalidates pending rail and suggestion reads on link edits, saves once and reindexes', async () => {
    vi.useFakeTimers()
    const save = vi.fn(async () => {})
    const index = vi.fn(async () => {})
    const session = editorSession('link-edit', { title: 'Draft', body: 'a b' },
      { save, index, remove: async () => {}, report: vi.fn() })
    const snapshot = session.read()
    const current = () => session.read() === snapshot
    const publish = vi.fn()
    requestRelated('link-edit', async () => [hit], current, publish, vi.fn())
    session.edit({ body: insertLink(snapshot.draft.body, 'OS Lab', 1).body })
    expect(current()).toBe(false)
    await vi.advanceTimersByTimeAsync(599)
    expect(publish).not.toHaveBeenCalled()
    expect(save).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(save).toHaveBeenCalledExactlyOnceWith({ id: 'link-edit', title: 'Draft', body: 'a[[OS Lab]] b' })
    expect(index).toHaveBeenCalledExactlyOnceWith('link-edit')
    expect(session.read().status).toBe('indexed')
  })

  it('drops results as soon as deletion starts', async () => {
    const session = editorSession('link-delete', { title: 'Gone', body: '' },
      { save: async () => {}, index: async () => {}, remove: async () => {}, report: vi.fn() })
    const snapshot = session.read()
    const publish = vi.fn()
    requestRelated('link-delete', async () => [hit], () => session.read() === snapshot, publish, vi.fn())
    await session.remove()
    expect(publish).not.toHaveBeenCalled()
  })
})
