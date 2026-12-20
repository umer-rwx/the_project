import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { SearchResult } from '../../engine/api'
import type { Tag } from '../../types'
import { SearchSnippet } from '../components/SearchSnippet'
import { effectiveMode, filterHits, scheduleSearch, splitQuery, toggleFilter } from './palette'
import { scheduleMatch, tagRows } from './tagMatching'

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

const result: SearchResult = { seq: 1, hits: [], tagHits: [], ms: 5 }
function tag(name: string, parentId: string | null = null): Tag {
  return { id: name, name, parentId, origin: 'user', createdAt: 0 }
}

it('renders only engine highlights as markup and leaves semantic text literal', () => {
  const html = renderToStaticMarkup(<SearchSnippet keyword
    text={'<img src=x> &amp; &lt;test&gt; <mark>hi</mark>'} />)
  expect(html).toBe('&lt;img src=x&gt; &amp; &lt;test&gt; <mark>hi</mark>')
  expect(renderToStaticMarkup(<SearchSnippet keyword={false} text={'<mark>x</mark> &amp;'} />))
    .toBe('&lt;mark&gt;x&lt;/mark&gt; &amp;amp;')
})

it('adds and removes only leading filters, preserving free text', () => {
  expect(toggleFilter('#os trip #later', 'ml')).toBe('#os #ml trip #later')
  expect(toggleFilter('#os #ml trip #later', 'os')).toBe('#ml trip #later')
  expect(splitQuery('#OS #os #ml').filters).toEqual(['os', 'ml'])
  expect(toggleFilter('#ml', 'ml')).toBe('')
})

it('requires all filters while including child tags', () => {
  const hit = { noteId: '1', matchedTagIds: ['child', 'ml'], score: 0, parts: {}, snippet: '' }
  expect(filterHits([hit, { ...hit, matchedTagIds: ['ml'] }], ['os', 'ml'],
    [tag('child', 'os'), tag('ml'), tag('os')])).toEqual([hit])
})

it('ends keyword loading after one debounced request even for zero hits', async () => {
  const publish = vi.fn()
  const run = vi.fn(async () => result)
  scheduleSearch(run, 'query', 'keyword', 1, publish, vi.fn())
  await vi.advanceTimersByTimeAsync(119)
  expect(run).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  expect(run).toHaveBeenCalledTimes(1)
  expect(publish).toHaveBeenCalledExactlyOnceWith(result, false)
})

it.each(['semantic', 'hybrid'] as const)('switches from fallback to progressive %s', async mode => {
  expect(effectiveMode(mode, false, 'q')).toBe('keyword')
  expect(effectiveMode(mode, true, '')).toBe('keyword')
  const publish = vi.fn()
  scheduleSearch(async (_, opts) => {
    if (opts.mode === mode) await new Promise(resolve => setTimeout(resolve, 10))
    return result
  }, 'q', effectiveMode(mode, true, 'q'), 1, publish, vi.fn())
  await vi.advanceTimersByTimeAsync(120)
  expect(publish).toHaveBeenCalledExactlyOnceWith(result, true)
  await vi.advanceTimersByTimeAsync(10)
  expect(publish).toHaveBeenLastCalledWith(result, false)
})

it('discards late previews and cancelled searches', async () => {
  const publish = vi.fn()
  const fail = vi.fn()
  const cancel = scheduleSearch(async () => {
    await new Promise(resolve => setTimeout(resolve, 150))
    return result
  }, 'old', 'keyword', 1, publish, fail)
  await vi.advanceTimersByTimeAsync(120)
  cancel()
  scheduleSearch(async (_, opts) => {
    if (opts.mode === 'keyword') await new Promise(resolve => setTimeout(resolve, 10))
    return { ...result, seq: 2 }
  }, 'new', 'hybrid', 2, publish, fail)
  await vi.runAllTimersAsync()
  expect(publish).toHaveBeenCalledExactlyOnceWith({ ...result, seq: 2 }, false)
  expect(fail).not.toHaveBeenCalled()
})

it('keeps lexical and similar ordering and suppresses duplicate creation', () => {
  const matches = { lexical: [tag('ml-lab'), tag('ml')], similar: [{ tag: tag('machine-learning'), sim: 0.8 }] }
  expect(tagRows('ML', matches, new Set(['ml-lab'])).map(row => row.kind)).toEqual(['lexical', 'similar'])
  expect(tagRows('new tag', matches, new Set(['ml'])).at(-1)).toEqual({ kind: 'create', name: 'new-tag' })
})

it('ignores old tag matches and reports errors for the current lookup', async () => {
  const publish = vi.fn()
  const fail = vi.fn()
  const cancel = scheduleMatch(async () => {
    await new Promise(resolve => setTimeout(resolve, 10))
    return { lexical: [tag('old')], similar: [] }
  }, 'old', publish, fail)
  await vi.advanceTimersByTimeAsync(100)
  cancel()
  scheduleMatch(async () => { throw new Error('lookup') }, 'new', publish, fail)
  await vi.runAllTimersAsync()
  expect(publish).not.toHaveBeenCalled()
  expect(fail).toHaveBeenCalledTimes(1)
})
