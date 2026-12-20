import type { Related, relatedNotes } from '@/engine/api'
import type { ID } from '@/types'
import type { logEvent } from '@/db/repositories'

export function requestRelated(
  id: ID, read: typeof relatedNotes, current: () => boolean,
  publish: (rows: Related[]) => void, fail: (error: unknown) => void,
) {
  let cancelled = false
  void read(id, 5).then(rows => {
    if (!cancelled && current()) publish(rows.filter(row => row.noteId !== id).slice(0, 5))
  }).catch(error => {
    if (!cancelled && current()) fail(error)
  })
  return () => { cancelled = true }
}

export function openRelated(
  from: ID, to: ID, rank: number, log: typeof logEvent,
  navigate: (path: string) => void, report: () => void,
) {
  void log('related_open', { from, to, rank }).catch(report)
  navigate('/n/' + to)
}
