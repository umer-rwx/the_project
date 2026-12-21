import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Tag } from '@/types'
import { acceptProposal, computeProposals, dismissProposal } from '@/engine/api'
import { getAllTags, getNoteIdsForTag, isDismissed, logEvent } from '@/db/repositories'
import { TagTree } from '../components/TagTree'
import { TagReviewCard } from '../components/TagReviewCard'
import { buildTagTree, reviewProblem, type TagReview } from './tagTree'
import { createProposalInbox, resolveProposal } from './proposals'

vi.mock('@/engine/api', () => ({
  acceptProposal: vi.fn(), computeProposals: vi.fn(), dismissProposal: vi.fn(),
}))
vi.mock('@/db/repositories', () => ({
  getAllTags: vi.fn(), getNoteIdsForTag: vi.fn(), isDismissed: vi.fn(), logEvent: vi.fn(),
}))

function tag(id: string, parentId: string | null = null): Tag {
  return { id, name: id, parentId, origin: 'user', createdAt: 1 }
}
const parent: TagReview = { kind: 'parent', key: 'pair', childTagId: 'a', parentTagId: 'b', confidence: 1 }
const merge: TagReview = { kind: 'merge', key: 'pair', dropTagId: 'a', keepTagId: 'b', sim: 0.93 }
const tags = [tag('a'), tag('b')]
const tree = buildTagTree(tags, [{ tagId: 'a', noteId: 'n' }, { tagId: 'b', noteId: 'n' }])

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(isDismissed).mockResolvedValue(false)
  vi.mocked(getAllTags).mockResolvedValue(tags)
})
afterEach(() => { vi.useRealTimers() })

it('renders expanded nested disclosures with independent parent filters, selection and unique note counts', () => {
  const nested = buildTagTree([tag('a'), tag('b', 'a'), tag('c', 'b'), tag('empty')], [
    { tagId: 'a', noteId: '1' }, { tagId: 'c', noteId: '1' }, { tagId: 'b', noteId: '2' },
  ])
  const html = renderToStaticMarkup(<TagTree tree={nested} selected={['b']} filter={vi.fn()} />)
  expect(html.match(/aria-expanded="true"/g)).toHaveLength(2)
  expect(html).toContain('Collapse #a')
  expect(html).toContain('Filter by #a, 2 notes including descendants')
  expect(html).toContain('Filter by #empty, 0 notes')
  expect(html).toContain('aria-pressed="true"')
  expect(html.indexOf('Children of #b')).toBeLessThan(html.indexOf('Filter by #c'))
  expect([...nested.nodes.get('c')!.notes]).toEqual(['1'])
})

it('keeps malformed paths visible exactly once without looping or modifying storage', () => {
  const input = [tag('a', 'b'), tag('b', 'a'), tag('lost', 'missing'), tag('self', 'self')]
  const invalid = buildTagTree(input, [])
  expect(invalid.roots).toHaveLength(4)
  expect(invalid.roots.every(node => node.invalid && !node.children.length)).toBe(true)
  expect(input[0].parentId).toBe('b')
})

it('blocks cycles, deep subtrees, missing tags and orphaning merges', () => {
  expect(reviewProblem(parent, buildTagTree([tag('a'), tag('b', 'a')], []))).toMatch(/cycle/)
  expect(reviewProblem(parent, buildTagTree([...tags, tag('x', 'a'), tag('y', 'x')], []))).toMatch(/three/)
  expect(reviewProblem(merge, buildTagTree([tag('a')], []))).toMatch(/available/)
  expect(reviewProblem(merge, buildTagTree([...tags, tag('c', 'a')], []))).toMatch(/children/)
})

it('explains merge direction, duplicate memberships and shared dismissal keys', () => {
  const html = renderToStaticMarkup(<TagReviewCard item={merge} tree={tree} disabled={false}
    sharedKey submit={vi.fn()} />)
  expect(html).toContain('Merge #a into #b')
  expect(html).toContain('1 directly tagged note.')
  expect(html).toContain('Dismissing hides both')
  expect(html).toContain('Accept merge')
  expect(html).not.toContain('cannot safely remove')
})

it('counts new tags and both reviews even when the tag pair shares an engine key', async () => {
  vi.useFakeTimers()
  vi.mocked(computeProposals).mockResolvedValue([
    { kind: 'new-tag', key: 'new', name: 'x', noteIds: ['1'], coherence: 1 }, parent, merge,
  ])
  const inbox = createProposalInbox()
  inbox.updateTags(tree)
  inbox.workspace(true)
  await vi.advanceTimersByTimeAsync(5000)
  expect(inbox.read().items.map(item => item.kind)).toEqual(['new-tag', 'parent', 'merge'])
  inbox.stop()
})

it('checks persisted parent before logging and does not dismiss the pair on acceptance', async () => {
  vi.mocked(getAllTags).mockResolvedValueOnce(tags).mockResolvedValue([tag('a', 'b'), tag('b')])
  await expect(resolveProposal(parent, 'accept')).resolves.toBe(true)
  expect(acceptProposal).toHaveBeenCalledWith(parent)
  expect(logEvent).toHaveBeenCalledWith('proposal_accept', { kind: 'parent', key: 'pair' })
  expect(dismissProposal).not.toHaveBeenCalled()
})

it('rejects silent parent no-ops and stale proposals without false success', async () => {
  await expect(resolveProposal(parent, 'accept')).rejects.toThrow(/verify/)
  vi.mocked(getAllTags).mockResolvedValue([tag('a', 'other'), tag('other'), tag('b')])
  await expect(resolveProposal(parent, 'accept')).rejects.toThrow(/already/)
  expect(acceptProposal).toHaveBeenCalledOnce()
  expect(logEvent).not.toHaveBeenCalled()
})

it('verifies the exact union of memberships and removal of the merged tag', async () => {
  vi.mocked(getAllTags).mockResolvedValueOnce(tags).mockResolvedValue([tag('b')])
  vi.mocked(getNoteIdsForTag).mockResolvedValueOnce(['1', '2']).mockResolvedValueOnce(['2', '3'])
    .mockResolvedValueOnce([]).mockResolvedValueOnce(['3', '1', '2'])
  await expect(resolveProposal(merge, 'accept')).resolves.toBe(true)
  expect(logEvent).toHaveBeenCalledWith('proposal_accept', { kind: 'merge', key: 'pair' })
})

it('fails verification after an incomplete merge', async () => {
  vi.mocked(getAllTags).mockResolvedValueOnce(tags).mockResolvedValue([tag('b')])
  vi.mocked(getNoteIdsForTag).mockResolvedValueOnce(['1']).mockResolvedValueOnce(['2'])
    .mockResolvedValueOnce([]).mockResolvedValueOnce(['2'])
  await expect(resolveProposal(merge, 'accept')).rejects.toThrow(/verify/)
  expect(logEvent).not.toHaveBeenCalled()
})

it.each([parent, merge])('persists $kind dismissal without accepting', async item => {
  vi.mocked(isDismissed).mockResolvedValueOnce(false).mockResolvedValue(true)
  await resolveProposal(item)
  expect(dismissProposal).toHaveBeenCalledWith('pair')
  expect(logEvent).toHaveBeenCalledWith('proposal_dismiss', { kind: item.kind, key: 'pair' })
  expect(acceptProposal).not.toHaveBeenCalled()
})

it('allows merge submission and still supports dismissal', async () => {
  vi.useFakeTimers()
  vi.mocked(computeProposals).mockResolvedValue([merge])
  vi.mocked(getAllTags).mockResolvedValueOnce(tags).mockResolvedValue([tag('b')])
  vi.mocked(getNoteIdsForTag).mockResolvedValueOnce(['1']).mockResolvedValueOnce(['2'])
    .mockResolvedValueOnce([]).mockResolvedValueOnce(['2', '1'])
  const inbox = createProposalInbox()
  inbox.updateTags(tree)
  inbox.workspace(true)
  await vi.advanceTimersByTimeAsync(5000)
  await inbox.submit(merge, 'accept')
  expect(acceptProposal).toHaveBeenCalledWith(merge)
  expect(logEvent).toHaveBeenCalledWith('proposal_accept', { kind: 'merge', key: merge.key })
  inbox.stop()
})
