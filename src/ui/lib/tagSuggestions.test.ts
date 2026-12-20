import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Note, NoteTag, Tag } from '@/types'
import type { TagSuggestion } from '@/engine/api'
import * as api from '@/engine/api'
import { getNote, getNoteTags, getTagByName, logEvent } from '@/db/repositories'
import { addManualTag, changeAssignedTag, decideSuggestion, deleteAfterTags, loadSuggestions } from './tagSuggestions'
import { offerUndo } from './autoTagToast'
import { toast } from 'sonner'

vi.mock('@/engine/api', () => ({
  applyTag: vi.fn(), createTag: vi.fn(), rejectSuggestion: vi.fn(),
  removeNote: vi.fn(), removeTag: vi.fn(), suggestTags: vi.fn(),
}))
vi.mock('@/db/repositories', () => ({
  getNote: vi.fn(), getNoteTags: vi.fn(), getTagByName: vi.fn(), logEvent: vi.fn(),
}))
vi.mock('sonner', () => ({ toast: vi.fn() }))

const item: TagSuggestion = {
  kind: 'existing', tagId: 'os', name: 'os', score: 0.78, band: 'confident',
  reasons: { centroid: 0.8, vote: 0.72, neighbourIds: ['lab'] },
}
const proposed: TagSuggestion = { ...item, kind: 'new', tagId: undefined, name: 'os-lab', band: 'plain' }
const current = () => true
let rows: NoteTag[]
const row: NoteTag = { noteId: 'a', tagId: 'os', createdAt: 12, source: 'auto', score: item.score }

beforeEach(() => {
  vi.resetAllMocks()
  rows = []
  vi.mocked(logEvent).mockResolvedValue()
  vi.mocked(getNote).mockResolvedValue({ id: 'a' } as Note)
  vi.mocked(getNoteTags).mockImplementation(async () => rows)
  vi.mocked(api.applyTag).mockImplementation(async (noteId, tagId, source, score) => {
    rows = [{ noteId, tagId, source, createdAt: 12, score }]
  })
  vi.mocked(api.createTag).mockResolvedValue({ id: 'created' } as Tag)
})

describe('indexed draft suggestions', () => {
  it.each(['editing', 'deleting', 'switching notes'])('discards a stale response after %s', async reason => {
    let active = 'a'
    let resolve!: (items: TagSuggestion[]) => void
    vi.mocked(api.suggestTags).mockReturnValueOnce(new Promise(done => { resolve = done }))
    const pending = loadSuggestions('a', () => active === 'a', new Set(), new Set())
    active = reason === 'switching notes' ? 'b' : reason
    resolve([item])
    expect(await pending).toBeUndefined()
    expect(logEvent).not.toHaveBeenCalled()
    expect(api.applyTag).not.toHaveBeenCalled()
  })

  it('logs one impression per draft and ignores a colliding new name', async () => {
    vi.mocked(api.suggestTags).mockResolvedValue([item, proposed])
    vi.mocked(getTagByName).mockResolvedValue({ id: 'existing' } as Tag)
    const seen = new Set<string>()
    expect(await loadSuggestions('a', current, new Set(), seen)).toEqual([item])
    await loadSuggestions('a', current, new Set(), seen)
    expect(logEvent).toHaveBeenCalledExactlyOnceWith('tag_shown', expect.objectContaining({
      noteId: 'a', tagId: 'os', band: 'confident', score: item.score,
    }))
  })

  it('accepts an existing suggestion with its score', async () => {
    await decideSuggestion('a', item, 'accepted', current)
    expect(api.applyTag).toHaveBeenCalledWith('a', 'os', 'accepted', item.score)
    expect(logEvent).toHaveBeenCalledWith('tag_accept', expect.objectContaining({ tagId: 'os' }))
  })

  it('persists rejection without applying or creating tags', async () => {
    await decideSuggestion('a', item, 'reject', current)
    await decideSuggestion('a', proposed, 'reject', current)
    expect(api.rejectSuggestion).toHaveBeenCalledExactlyOnceWith('a', 'os')
    expect(api.createTag).not.toHaveBeenCalled()
    expect(api.applyTag).not.toHaveBeenCalled()
    expect(logEvent).toHaveBeenCalledWith('tag_reject', expect.objectContaining({ tagId: 'os' }))
  })

  it('creates a new name only on explicit acceptance', async () => {
    await decideSuggestion('a', proposed, 'accepted', current)
    expect(api.createTag).toHaveBeenCalledWith('os-lab')
    expect(api.applyTag).toHaveBeenCalledWith('a', 'created', 'accepted', proposed.score)
  })

  it('uses the engine band and never auto-creates, even for a confident new name', async () => {
    await decideSuggestion('a', { ...item, band: 'plain' }, 'auto', current)
    await decideSuggestion('a', { ...proposed, band: 'confident' }, 'auto', current)
    expect(api.createTag).not.toHaveBeenCalled()
    expect(api.applyTag).not.toHaveBeenCalled()
    expect(await decideSuggestion('a', item, 'auto', current)).toEqual(row)
    await decideSuggestion('a', item, 'auto', current)
    expect(api.applyTag).toHaveBeenCalledExactlyOnceWith('a', 'os', 'auto', item.score)
  })

  it('rechecks the active note after async reads before applying', async () => {
    let active = 'a'
    vi.mocked(getNoteTags).mockImplementationOnce(async () => { active = 'b'; return [] })
    await decideSuggestion('a', item, 'auto', () => active === 'a')
    expect(api.applyTag).not.toHaveBeenCalled()
  })

  it('confirms auto assignments and ignores stale Undo after confirmation or replacement', async () => {
    rows = [row]
    await changeAssignedTag(row, 'confirm')
    expect(api.applyTag).toHaveBeenCalledWith('a', 'os', 'accepted', row.score)
    expect(await changeAssignedTag(row, 'undo')).toBe(false)
    rows = [{ ...row, createdAt: 99 }]
    expect(await changeAssignedTag(row, 'undo')).toBe(false)
    expect(api.removeTag).not.toHaveBeenCalled()
  })

  it('queues separate six-second Undo actions bound to their original notes', async () => {
    rows = [row]
    offerUndo(row, 'os', 'First note')
    offerUndo({ ...row, noteId: 'b' }, 'os', 'Second note')
    expect(toast).toHaveBeenCalledTimes(1)
    const options = vi.mocked(toast).mock.calls[0][1]!
    expect(options.duration).toBe(6000)
    const action = options.action
    if (!action || typeof action !== 'object' || !('onClick' in action)) throw new Error('Missing Undo action')
    action.onClick({} as React.MouseEvent<HTMLButtonElement>)
    expect(toast).toHaveBeenCalledTimes(2)
    await vi.waitFor(() => expect(logEvent).toHaveBeenCalledWith('tag_undo',
      expect.objectContaining({ noteId: 'a', tagId: 'os' })))
    expect(api.removeTag).toHaveBeenCalledWith('a', 'os', { reject: true })
    const close = vi.mocked(toast).mock.calls[1][1]?.onAutoClose as () => void
    close()
  })

  it('rejects a removed automatic tag but leaves manual removals unpenalized', async () => {
    rows = [row]
    await changeAssignedTag(row, 'remove')
    expect(api.removeTag).toHaveBeenCalledWith('a', 'os', { reject: true })
    rows = [{ ...row, source: 'manual' }]
    await changeAssignedTag(rows[0], 'remove')
    expect(api.removeTag).toHaveBeenLastCalledWith('a', 'os', undefined)
    expect(logEvent).toHaveBeenCalledTimes(1)
  })

  it('orders deletion after pending writes and ignores subsequent actions on a deleted note', async () => {
    vi.mocked(api.removeNote).mockImplementation(async () => {
      vi.mocked(getNote).mockResolvedValue(undefined)
      rows = []
    })
    await Promise.all([decideSuggestion('a', item, 'auto', current), deleteAfterTags('a')])
    expect(api.applyTag).toHaveBeenCalledBefore(vi.mocked(api.removeNote))
    await decideSuggestion('a', item, 'auto', current)
    await addManualTag('a', 'os')
    expect(api.applyTag).toHaveBeenCalledTimes(1)
  })
})
