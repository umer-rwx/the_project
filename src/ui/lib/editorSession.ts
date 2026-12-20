export type Draft = { title: string; body: string }
type Status = 'idle' | 'saving' | 'saved' | 'indexing' | 'indexed' | 'save-error' | 'index-error' | 'deleting' | 'deleted'
type Session = ReturnType<typeof createSession>
type Operations = {
  save: (draft: Draft & { id: string }) => Promise<unknown>
  index: (id: string) => Promise<void>
  remove: (id: string) => Promise<void>
  report: (message: string, retry: () => void) => void
}

// Keep work alive across route changes, including a quick return to the same note.
const pending = new Map<string, Session>()

export function editorSession(id: string, initial: Draft, ops: Operations): Session {
  return pending.get(id) ?? createSession(id, initial, ops)
}

// Proposal clustering waits for the final save/index job, including route changes.
const activityListeners = new Set<() => void>()

export function watchEditorActivity(listener: () => void) {
  activityListeners.add(listener)
  return () => { activityListeners.delete(listener) }
}

export function editorsBusy() {
  return [...pending.values()].some(session =>
    ['saving', 'indexing', 'deleting'].includes(session.read().status))
}

export function flushEditors() {
  for (const session of pending.values()) session.flush()
  return [...pending.values()].some(session => session.dirty())
}

// The Settings dialog keeps the editor inaccessible during the transfer.
export async function prepareWorkspace(replace: boolean) {
  const sessions = [...pending.values()]
  if (sessions.some(session => session.read().status === 'deleting')) {
    throw new Error('Wait for note deletion to finish and try again.')
  }
  const hadDraft = sessions.some(session => session.dirty())
  await Promise.all(sessions.map(session => session.settle()))
  if (replace && hadDraft) {
    throw new Error('Pending changes saved. Export a backup before choosing Import again.')
  }
}

export function resetImportedSessions() {
  // An index failure can retain a detached session with an ID reused in the backup.
  pending.clear()
  activityListeners.forEach(listener => listener())
}

function createSession(id: string, initial: Draft, ops: Operations) {
  let snapshot: { draft: Draft; status: Status } = {
    draft: { title: initial.title, body: initial.body }, status: 'idle',
  }
  let revision = 0
  let persisted = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let saving: Promise<void> | undefined
  let indexing: Promise<void> | undefined
  let closed = false
  const listeners = new Set<() => void>()

  function update(status: Status, draft = snapshot.draft) {
    snapshot = { status, draft }
    listeners.forEach(listener => listener())
    activityListeners.forEach(listener => listener())
  }

  function release() {
    if (!listeners.size && !saving && !indexing && persisted === revision &&
        !closed && snapshot.status !== 'index-error' && pending.get(id) === session) {
      pending.delete(id)
    }
  }

  // Indexing can be slow. Serialize index jobs without delaying new text writes.
  function index(version: number) {
    if (closed || version !== revision) return
    update('indexing')
    indexing = (indexing ?? Promise.resolve()).then(async () => {
      if (closed || version !== revision) return
      try {
        await ops.index(id)
        if (!closed && version === revision) update('indexed')
      } catch {
        if (closed || version !== revision) return
        update('index-error')
        ops.report('Note saved, but indexing failed', () => {
          if (pending.get(id) === session && snapshot.status === 'index-error') index(version)
        })
      }
    })
    const job = indexing
    void job.then(() => {
      if (indexing === job) indexing = undefined
      release()
    })
  }

  function flush() {
    clearTimeout(timer)
    timer = undefined
    if (closed || saving || persisted === revision) return
    const version = revision
    const input = { ...snapshot.draft, id }
    update('saving')
    saving = ops.save(input).then(() => {
      persisted = version
      index(version)
    }).catch(() => {
      if (closed || version !== revision) return
      update('save-error')
      ops.report('Could not save note', () => {
        if (version === revision && snapshot.status === 'save-error') flush()
      })
    }).finally(() => {
      saving = undefined
      if (version !== revision && !timer) flush()
      release()
    })
  }

  function edit(patch: Partial<Draft>) {
    if (closed) return
    pending.set(id, session)
    revision++
    update('saving', { ...snapshot.draft, ...patch })
    clearTimeout(timer)
    timer = setTimeout(flush, 600)
  }

  async function remove() {
    if (closed) return false
    pending.set(id, session)
    closed = true
    clearTimeout(timer)
    timer = undefined
    update('deleting')
    try {
      await Promise.all([saving, indexing])
      await ops.remove(id)
      update('deleted')
      pending.delete(id)
      return true
    } catch (error) {
      closed = false
      update('saved')
      if (persisted !== revision) flush()
      else index(revision)
      throw error
    }
  }

  async function settle() {
    flush()
    while (saving) await saving
    if (persisted !== revision) throw new Error('Save failed. Workspace transfer stopped to protect your changes.')
    await indexing
  }

  const session = {
    settle, edit, flush, remove,
    dirty: () => !closed && revision !== persisted,
    read: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener)
      pending.set(id, session)
      return () => {
        listeners.delete(listener)
        if (!listeners.size) {
          if (timer) flush()
          release()
        }
      }
    },
  }
  return session
}
