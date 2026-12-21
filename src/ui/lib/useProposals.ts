import { useLayoutEffect, useState, useSyncExternalStore } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { toast } from 'sonner'
import { useNotes } from '@/db/hooks'
import { buildTagTree } from './tagTree'
import { getAllDismissals, getAllTags, getAllNoteTags } from '@/db/repositories'
import { editorsBusy, watchEditorActivity } from './editorSession'
import { createProposalInbox, type Submit } from './proposals'
import { useEngineStatus } from './useEngineStatus'

export function useProposals() {
  const [inbox] = useState(createProposalInbox)
  const state = useSyncExternalStore(inbox.subscribe, inbox.read)
  const busy = useSyncExternalStore(watchEditorActivity, editorsBusy)
  const { modelReady, queued } = useEngineStatus()
  const notes = useNotes()
  const tree = useLiveQuery(async () => {
    const [tags, rows] = await Promise.all([getAllTags(), getAllNoteTags()])
    return buildTagTree(tags, rows)
  }, [])
  const dismissals = useLiveQuery(() => getAllDismissals(), [])
  const ready = modelReady && !busy && !!notes && !!tree && !!dismissals

  useLayoutEffect(() => {
    inbox.workspace(ready)
    return inbox.stop
  }, [inbox, ready, notes])

  useLayoutEffect(() => {
    inbox.updateTags(tree)
  }, [inbox, tree, dismissals])

  const submit: Submit = async (proposal, decision) => {
    const result = await inbox.submit(proposal, decision)
    if (!result) return
    const message = !decision ? 'Proposal dismissed' : proposal.kind === 'merge' ? 'Tags merged'
      : proposal.kind === 'parent' ? 'Parent tag updated' : 'Tag created and applied'
    toast.success(message, {
      description: result.logged ? undefined : 'Could not record the review event.',
    })
  }

  return {
    state, submit, retry: inbox.refresh, modelReady, failed: !modelReady && queued === 0,
    titles: new Map(notes?.map(note => [note.id, note.title.trim() || 'Untitled'])),
    tree,
    names: new Set(tree ? [...tree.nodes.values()].map(node => node.tag.name) : []),
  }
}
