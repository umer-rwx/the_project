import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { NotesRoute } from './NotesRoute'
import * as store from '../store'
import { useNotes, useNoteTags } from '@/db/hooks'

const { useUiStore } = store

vi.mock('@/db/hooks', () => ({ useNotes: vi.fn(), useNoteTags: vi.fn() }))
vi.mock('../lib/actions', () => ({}))
vi.mock('./EditorRoute', () => ({ EditorRoute: () => null }))

afterEach(() => {
  useUiStore.setState(useUiStore.getInitialState())
  vi.restoreAllMocks()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

function renderList() {
  // React static rendering otherwise uses the initial Zustand snapshot.
  vi.spyOn(store, 'useUiStore').mockImplementation(selector => selector!(useUiStore.getState()))
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 2, 10, 1))
  vi.mocked(useNotes).mockReturnValue([0, 0, 1, 7, 8].map((days, i) => ({
    id: String(i), title: ['Zulu', 'Alpha', '', 'Week', 'Archive'][i], body: 'Preview text',
    updatedAt: new Date(2026, 2, 10 - days, 0).getTime(), createdAt: 0,
  })))
  return renderToStaticMarkup(<MemoryRouter><NotesRoute /></MemoryRouter>)
}

it('groups compact titles once per local date range without resorting ties or fetching tags', () => {
  const html = renderList()
  expect(html).toMatch(/Today.*Zulu.*Alpha.*Yesterday.*Untitled.*Previous 7 days.*Week.*Earlier.*Archive/)
  expect(html.match(/<h2/g)).toHaveLength(4)
  expect(html).not.toContain('Preview text')
  expect(useNoteTags).not.toHaveBeenCalled()
  expect(html).toContain('Notes list view: Compact')
})

it('keeps detailed metadata independent of Compact interface density', () => {
  useUiStore.getState().setAppearance({ density: 'Compact' })
  useUiStore.getState().setNotesView('Detailed')
  vi.mocked(useNoteTags).mockReturnValue([{
    tagId: 't', noteId: '0', createdAt: 0, source: 'manual',
    tag: { id: 't', name: 'garden', createdAt: 0, parentId: null, origin: 'user' },
  }])
  const html = renderList()
  expect(html).toMatch(/Zulu.*1h ago.*Preview text.*#garden/)
  expect(html).not.toContain('<h2')
  expect(html).toContain('Notes list view: Detailed')
})

it('rehydrates the view, preserves other preferences and falls back for invalid or legacy data', async () => {
  const storage = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: storage.get.bind(storage), setItem: storage.set.bind(storage) })
  useUiStore.getState().setAppearance({ palette: 'Modus', font: 'Mono' })
  useUiStore.getState().setNotesView('Detailed')
  const key = 'semantic-notes-ui'
  const saved = storage.get(key)!
  useUiStore.getState().setNotesView('Compact')
  storage.set(key, saved)
  await useUiStore.persist.rehydrate()
  expect(useUiStore.getState()).toMatchObject({ notesView: 'Detailed', appearance: { palette: 'Modus', font: 'Mono' } })
  const restore = async (value: unknown) => {
    storage.set(key, JSON.stringify({ version: 0, state: { notesView: value } }))
    await useUiStore.persist.rehydrate()
    return useUiStore.getState().notesView
  }
  expect(await restore('Detailed')).toBe('Detailed')
  expect(await restore('bad')).toBe('Compact')
  useUiStore.getState().setNotesView('Detailed')
  expect(await restore(undefined)).toBe('Compact')
})
