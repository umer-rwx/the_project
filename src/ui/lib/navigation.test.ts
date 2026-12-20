import { describe, expect, it, vi } from 'vitest'
import { createShortcuts } from './navigation'
import { editorSession, prepareWorkspace, resetImportedSessions } from './editorSession'

const stroke = (key: string) => ({
  key, defaultPrevented: false, repeat: false, isComposing: false, shiftKey: false,
  altKey: false, metaKey: false, ctrlKey: false,
})

describe('workspace shortcuts', () => {
  it.each([['m', '/map'], ['i', '/inbox']])('routes g then %s only once', (key, path) => {
    const run = createShortcuts()
    expect(run(stroke('g'), false, false, 0)).toBeUndefined()
    expect(run(stroke(key), false, false, 500)).toBe(path)
    expect(run(stroke(key), false, false, 501)).toBeUndefined()
  })

  it('cancels on timeout, editable fields, modal focus and composition', () => {
    const run = createShortcuts()
    for (const reason of ['timeout', 'typing', 'modal', 'ime', 'handled']) {
      run(stroke('g'), false, false, 0)
      expect(run({ ...stroke('m'), isComposing: reason === 'ime', defaultPrevented: reason === 'handled' },
        reason === 'typing', reason === 'modal', reason === 'timeout' ? 1100 : 50)).toBeUndefined()
    }
    run(stroke('g'), true, false, 0)
    expect(run(stroke('i'), false, false, 40)).toBeUndefined()
  })

  it('allows search and creation in editors but avoids repeats and modal conflicts', () => {
    const run = createShortcuts()
    expect(run({ ...stroke('k'), ctrlKey: true }, true, false, 1)).toBe('search')
    const create = { ...stroke('n'), metaKey: true }
    expect(run(create, true, false, 2)).toBe('create')
    expect(run(create, false, true, 3)).toBeUndefined()
    expect(run({ ...create, repeat: true }, false, false, 4)).toBeUndefined()
  })
})

function setup(save = vi.fn(async () => {}), index = vi.fn(async () => {})) {
  const session = editorSession('draft', { title: 'title', body: '' },
    { save, index, remove: vi.fn(), report: vi.fn() })
  session.edit({ body: 'latest' })
  return session
}

describe('workspace transfer', () => {
  it('saves pending text but stops replacement until the user can back it up', async () => {
    const save = vi.fn(async () => {})
    setup(save)
    await expect(prepareWorkspace(true)).rejects.toThrow(/Export a backup/)
    expect(save).toHaveBeenCalledWith({ id: 'draft', title: 'title', body: 'latest' })
    await expect(prepareWorkspace(true)).resolves.toBeUndefined()
  })

  it('drains overlapping revisions and waits for indexing before export', async () => {
    let release!: () => void
    const first = new Promise<void>(resolve => { release = resolve })
    const save = vi.fn(async () => {}).mockReturnValueOnce(first)
    const index = vi.fn(async () => {})
    const session = setup(save, index)
    session.flush()
    session.edit({ body: 'newer' })
    const transfer = prepareWorkspace(false)
    release()
    await transfer
    expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ body: 'newer' }))
    expect(index).toHaveBeenCalledOnce()
  })

  it('preserves the draft and blocks transfers when persistence fails', async () => {
    const session = setup(vi.fn(async () => { throw new Error('quota') }))
    await expect(prepareWorkspace(false)).rejects.toThrow(/Save failed/)
    await expect(prepareWorkspace(true)).rejects.toThrow(/Save failed/)
    expect(session.dirty()).toBe(true)
    resetImportedSessions()
  })

  it('discards detached index failures when an imported note reuses the same ID', async () => {
    const prior = setup(undefined, vi.fn(async () => { throw new Error('index') }))
    await expect(prepareWorkspace(true)).rejects.toThrow(/Export/)
    expect(prior.read().status).toBe('index-error')
    resetImportedSessions()
    expect(setup()).not.toBe(prior)
    await prepareWorkspace(false)
  })
})
