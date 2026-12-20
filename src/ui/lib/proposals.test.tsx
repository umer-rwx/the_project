import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { acceptProposal, computeProposals, dismissProposal, type Proposal } from '@/engine/api'
import { getNote, getNoteIdsForTag, getTagByName, isDismissed, logEvent } from '@/db/repositories'
import { ProposalCard } from '../components/ProposalCard'
import { createProposalInbox, resolveProposal, toggleMember, validateEdits, type ClusterProposal } from './proposals'
import { editorSession, editorsBusy, watchEditorActivity } from './editorSession'

vi.mock('@/engine/api', () => ({
  acceptProposal: vi.fn(), computeProposals: vi.fn(), dismissProposal: vi.fn(),
}))
vi.mock('@/db/repositories', () => ({
  getNote: vi.fn(), getTagByName: vi.fn(), getNoteIdsForTag: vi.fn(),
  isDismissed: vi.fn(), logEvent: vi.fn(),
}))

const card: ClusterProposal = {
  kind: 'new-tag', key: 'cluster', name: 'bread', coherence: 0.81, noteIds: ['a', 'b', 'c'],
}
const edits = { name: 'Bread Baking', noteIds: ['a', 'c'] }
const tag = { id: 't', name: 'bread-baking', origin: 'user' as const, parentId: null, createdAt: 1 }

beforeEach(() => {
  vi.useFakeTimers()
  vi.resetAllMocks()
  vi.mocked(computeProposals).mockResolvedValue([card])
  vi.mocked(isDismissed).mockResolvedValueOnce(false).mockResolvedValue(true)
  vi.mocked(getNote).mockImplementation(async id => ({ id, body: '', title: id, createdAt: 1, updatedAt: 1 }))
})
afterEach(() => { vi.useRealTimers() })

it('renders an editable proposal with coherence, checked titles and both actions', () => {
  const html = renderToStaticMarkup(<ProposalCard proposal={card} submit={vi.fn()} disabled={false}
    titles={new Map([['a', '<One>'], ['b', 'Two'], ['c', 'Three']])} names={new Set()} />)
  for (const label of ['value="bread"', '81%', '&lt;One&gt;', 'Two', 'Three', 'Create tag and apply', 'Dismiss']) {
    expect(html).toContain(label)
  }
  expect(html.match(/checked=""/g)).toHaveLength(3)
})

it('allows reselection, requires a member and checks normalized names', () => {
  const selected = toggleMember(card.noteIds, 'b')
  expect(selected).toEqual(edits.noteIds)
  expect(toggleMember(selected, 'b')).toEqual(['a', 'c', 'b'])
  expect(validateEdits(edits, new Set())).toBe('')
  expect(validateEdits(edits, new Set([tag.name]))).toMatch(/exists/)
  expect(validateEdits({ ...edits, name: '---' }, new Set())).toBeTruthy()
  expect(validateEdits({ ...edits, noteIds: [] }, new Set())).toMatch(/at least/)
})

it('waits five seconds after the final editor index even across navigation', async () => {
  const inbox = createProposalInbox()
  const sync = () => inbox.workspace(!editorsBusy())
  const off = watchEditorActivity(sync)
  sync()
  let finish!: () => void
  const indexing = new Promise<void>(resolve => { finish = resolve })
  const session = editorSession('note', { title: '', body: '' }, {
    save: async () => {}, index: () => indexing, report: vi.fn(), remove: vi.fn(),
  })
  const leave = session.subscribe(() => {})
  session.edit({ title: 'draft' })
  leave()
  await vi.advanceTimersByTimeAsync(8000)
  finish()
  await vi.advanceTimersByTimeAsync(4999)
  expect(computeProposals).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  expect(computeProposals).toHaveBeenCalledTimes(1)
  off()
  inbox.stop()
})

it('ignores stale results and serializes repeated refreshes while MiniLM restarts', async () => {
  let finish!: (items: Proposal[]) => void
  vi.mocked(computeProposals).mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  const inbox = createProposalInbox()
  inbox.workspace(true)
  await vi.advanceTimersByTimeAsync(5000)
  inbox.workspace(false)
  await vi.advanceTimersByTimeAsync(6000)
  inbox.workspace(true)
  inbox.refresh()
  await vi.advanceTimersByTimeAsync(5000)
  expect(computeProposals).toHaveBeenCalledTimes(1)
  const seen: string[] = []
  inbox.subscribe(() => seen.push(...inbox.read().items.map(item => item.key)))
  finish([{ ...card, key: 'stale' }])
  await vi.advanceTimersByTimeAsync(0)
  expect(seen).toEqual(['cluster'])
  expect(computeProposals).toHaveBeenCalledTimes(2)
})

it('counts only P0 cards and records a single verified dismissal on double activation', async () => {
  vi.mocked(computeProposals).mockResolvedValueOnce([card,
    { kind: 'merge', key: 'm', keepTagId: '1', dropTagId: '2', sim: 1 },
  ]).mockResolvedValue([])
  const inbox = createProposalInbox()
  inbox.workspace(true)
  await vi.advanceTimersByTimeAsync(5000)
  expect(inbox.read().items).toHaveLength(1)
  await Promise.all([inbox.submit(card), inbox.submit(card)])
  await vi.advanceTimersByTimeAsync(100)
  expect(inbox.read().items).toHaveLength(0)
  expect(dismissProposal).toHaveBeenCalledExactlyOnceWith(card.key)
  expect(logEvent).toHaveBeenCalledWith('proposal_dismiss', { key: card.key, kind: card.kind })
})

it('checks the selected membership and saves a partial review without a dismissal event', async () => {
  vi.mocked(getTagByName).mockResolvedValueOnce(undefined).mockResolvedValue(tag)
  vi.mocked(getNoteIdsForTag).mockResolvedValue(['c', 'a'])
  expect(await resolveProposal(card, edits)).toBe(true)
  expect(acceptProposal).toHaveBeenCalledWith(card, { name: tag.name, noteIds: edits.noteIds })
  expect(dismissProposal).toHaveBeenCalledWith(card.key)
  expect(logEvent).toHaveBeenCalledExactlyOnceWith('proposal_accept', { kind: card.kind, key: card.key })
})

it.each([[], ['a'], ['a', 'b', 'c']].map(ids => ({ ids })))('rejects incorrect persisted members $ids', async ({ ids }) => {
  vi.mocked(getTagByName).mockResolvedValueOnce(undefined).mockResolvedValue(tag)
  vi.mocked(getNoteIdsForTag).mockResolvedValue(ids)
  await expect(resolveProposal(card, edits)).rejects.toThrow(/verify/)
  expect(dismissProposal).not.toHaveBeenCalled()
  expect(logEvent).not.toHaveBeenCalled()
})

it('supports retry after computation failure and retains a card when dismissal fails', async () => {
  vi.mocked(computeProposals).mockRejectedValueOnce(new Error())
  const inbox = createProposalInbox()
  inbox.workspace(true)
  await vi.advanceTimersByTimeAsync(5000)
  expect(inbox.read().phase).toBe('error')
  inbox.refresh()
  await vi.advanceTimersByTimeAsync(100)
  vi.mocked(isDismissed).mockResolvedValue(false)
  expect(await inbox.submit(card)).toBeUndefined()
  expect(inbox.read()).toMatchObject({ items: [card], error: 'Could not verify dismissal.' })
  expect(logEvent).not.toHaveBeenCalled()
})
