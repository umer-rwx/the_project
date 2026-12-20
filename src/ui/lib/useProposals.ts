import { useLayoutEffect, useState, useSyncExternalStore } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { toast } from 'sonner'
import { useNotes, useTags } from '@/db/hooks'
import { getAllDismissals } from '@/db/repositories'
import { editorsBusy, watchEditorActivity } from './editorSession'
import { createProposalInbox, type Submit } from './proposals'
import { useEngineStatus } from './useEngineStatus'

export function useProposals() {
  const [inbox] = useState(createProposalInbox)
  const state = useSyncExternalStore(inbox.subscribe, inbox.read)
  const busy = useSyncExternalStore(watchEditorActivity, editorsBusy)
  const { modelReady, queued } = useEngineStatus()
  const notes = useNotes()
  const tags = useTags()
  const dismissals = useLiveQuery(() => getAllDismissals(), [])
  const ready = modelReady && !busy && !!notes && !!tags && !!dismissals

  useLayoutEffect(() => {
    inbox.workspace(ready)
    return inbox.stop
  }, [inbox, ready, notes])

  useLayoutEffect(() => {
    inbox.refresh()
  }, [inbox, tags, dismissals])

  const submit: Submit = async (proposal, edits) => {
    const result = await inbox.submit(proposal, edits)
    if (!result) return
    toast.success(edits ? 'Tag created and applied' : 'Proposal dismissed', {
      description: result.logged ? undefined : 'Could not record the review event.',
    })
  }

  return {
    state, submit, retry: inbox.refresh, modelReady, failed: !modelReady && queued === 0,
    titles: new Map(notes?.map(note => [note.id, note.title.trim() || 'Untitled'])),
    names: new Set(tags?.map(tag => tag.name)),
  }
}
