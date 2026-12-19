import { toast } from 'sonner'
import { loadSampleWorkspace, saveNote } from '@/db/repositories'
import { rebuildAll } from '@/engine/api'
import type { Note } from '@/types'

export interface LoadProgress {
  done: number
  total: number
}

/** Create a blank note and return it so callers can navigate to its editor. */
export async function createNote(): Promise<Note> {
  return saveNote({ title: 'Untitled', body: '' })
}

/** Idempotently add the demo workspace and (re)build the search engine over it. */
export async function loadSample(onProgress?: (progress: LoadProgress) => void): Promise<void> {
  await loadSampleWorkspace()
  await rebuildAll((done, total) => onProgress?.({ done, total }))
}

export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

/** One consistent error toast, with a retry action when the caller can provide one. */
export function showError(message: string, retry?: () => void): void {
  toast.error(message, retry ? { action: { label: 'Retry', onClick: retry } } : undefined)
}
