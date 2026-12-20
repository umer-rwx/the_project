import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { editorSession } from './editorSession'

function deferred() {
  let resolve!: () => void
  const promise = new Promise<void>(done => { resolve = done })
  return { promise, resolve }
}

function setup() {
  const ops = {
    save: vi.fn(async () => {}),
    index: vi.fn(async () => {}),
    remove: vi.fn(async () => {}),
    report: vi.fn(),
  }
  const id = String(++counter)
  const open = () => editorSession(id, { title: 'Original', body: '' }, ops)
  return { session: open(), open, ops, id }
}

let counter = 0
beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

it('debounces for 600 ms from the last edit', async () => {
  const { session, ops, id } = setup()
  session.edit({ body: 'one' })
  await vi.advanceTimersByTimeAsync(500)
  session.edit({ title: 'two' })
  await vi.advanceTimersByTimeAsync(599)
  expect(ops.save).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  expect(ops.save).toHaveBeenCalledExactlyOnceWith({ id, title: 'two', body: 'one' })
  expect(session.read().status).toBe('indexed')
})

it('flushes on leaving and serializes edits on an immediate return', async () => {
  const { session, ops, open } = setup()
  const gate = deferred()
  ops.save.mockReturnValueOnce(gate.promise)
  const leave = session.subscribe(() => {})
  session.edit({ body: 'first' })
  leave()
  expect(ops.save).toHaveBeenCalledTimes(1)
  const returned = open()
  expect(returned.read().draft.body).toBe('first')
  returned.edit({ body: 'second' })
  await vi.advanceTimersByTimeAsync(600)
  expect(ops.save).toHaveBeenCalledTimes(1)
  gate.resolve()
  await vi.advanceTimersByTimeAsync(0)
  expect(ops.save).toHaveBeenLastCalledWith(expect.objectContaining({ body: 'second' }))
  expect(ops.index).toHaveBeenCalledTimes(1)
})

it('ignores an obsolete save retry and cancels a pending edit on deletion', async () => {
  const { session, ops, id } = setup()
  ops.save.mockRejectedValueOnce(new Error())
  session.edit({ body: 'old' })
  await vi.advanceTimersByTimeAsync(600)
  expect(session.read().status).toBe('save-error')
  const retry = ops.report.mock.calls[0][1]
  session.edit({ body: 'new' })
  retry()
  await session.remove()
  retry()
  session.flush()
  await vi.advanceTimersByTimeAsync(1000)
  expect(ops.save).toHaveBeenCalledTimes(1)
  expect(ops.remove).toHaveBeenCalledExactlyOnceWith(id)
})

it.each(['save', 'index'] as const)('waits for active %s before deleting', async phase => {
  const { session, ops } = setup()
  const gate = deferred()
  ops[phase].mockReturnValueOnce(gate.promise)
  session.edit({ body: 'first' })
  await vi.advanceTimersByTimeAsync(600)
  session.edit({ body: 'pending' })
  const removal = session.remove()
  await vi.advanceTimersByTimeAsync(700)
  expect(ops.remove).not.toHaveBeenCalled()
  gate.resolve()
  await removal
  expect(ops.save).toHaveBeenCalledTimes(1)
  expect(ops.remove).toHaveBeenCalledTimes(1)
  expect(session.read().status).toBe('deleted')
})

it('resumes pending persistence after deletion fails', async () => {
  const { session, ops } = setup()
  ops.remove.mockRejectedValueOnce(new Error('failed'))
  session.edit({ body: 'keep' })
  await expect(session.remove()).rejects.toThrow('failed')
  await vi.advanceTimersByTimeAsync(0)
  expect(ops.save).toHaveBeenCalledWith(expect.objectContaining({ body: 'keep' }))
  expect(session.read().status).toBe('indexed')
})

it('retries indexing without rewriting saved text', async () => {
  const { session, ops } = setup()
  ops.index.mockRejectedValueOnce(new Error())
  session.edit({ body: 'saved' })
  await vi.advanceTimersByTimeAsync(600)
  expect(session.read().status).toBe('index-error')
  ops.report.mock.calls[0][1]()
  await vi.advanceTimersByTimeAsync(0)
  expect(ops.index).toHaveBeenCalledTimes(2)
  expect(ops.save).toHaveBeenCalledTimes(1)
})

it('persists the latest text while a previous index job is still running', async () => {
  const { session, ops } = setup()
  const gate = deferred()
  ops.index.mockReturnValueOnce(gate.promise)
  session.edit({ body: 'one' })
  await vi.advanceTimersByTimeAsync(600)
  session.edit({ body: 'two' })
  await vi.advanceTimersByTimeAsync(600)
  expect(ops.save).toHaveBeenCalledTimes(2)
  expect(ops.index).toHaveBeenCalledTimes(1)
  gate.resolve()
  await vi.advanceTimersByTimeAsync(0)
  expect(ops.index).toHaveBeenCalledTimes(2)
  expect(session.read().status).toBe('indexed')
})
