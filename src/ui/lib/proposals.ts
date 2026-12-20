import type { Proposal } from '@/engine/api'
import { acceptProposal, computeProposals, dismissProposal } from '@/engine/api'
import { getNote, getNoteIdsForTag, getTagByName, isDismissed, logEvent } from '@/db/repositories'
import { slugify } from '@/lib/text'

export type ClusterProposal = Extract<Proposal, { kind: 'new-tag' }>
export type ProposalEdits = { name: string; noteIds: string[] }
export type Submit = (proposal: ClusterProposal, edits?: ProposalEdits) => void

export function validateEdits({ name, noteIds }: ProposalEdits, names: Set<string>) {
  const slug = slugify(name)
  if (!slug || !/^[a-z0-9 -]+$/i.test(name.trim())) return 'Use letters, numbers, spaces or hyphens.'
  if (names.has(slug)) return 'This tag already exists. Choose a new name.'
  if (!noteIds.length) return 'Select at least one note.'
  return ''
}

export function toggleMember(selected: string[], id: string) {
  return selected.includes(id) ? selected.filter(value => value !== id) : [...selected, id]
}

export function pendingClusters(proposals: Proposal[]) {
  return proposals.filter((item): item is ClusterProposal => item.kind === 'new-tag')
}

export async function resolveProposal(proposal: ClusterProposal, edits?: ProposalEdits) {
  const { kind, key } = proposal
  if (await isDismissed(key)) throw new Error('This proposal has already been reviewed.')
  if (edits) {
    const error = validateEdits(edits, new Set())
    if (error) throw new Error(error)
    const name = slugify(edits.name)
    const selected = new Set(edits.noteIds)
    if (selected.size !== edits.noteIds.length || edits.noteIds.some(id => !proposal.noteIds.includes(id))) {
      throw new Error('Invalid member selection. Refresh the Inbox.')
    }
    if (await getTagByName(name)) throw new Error('This tag already exists. Choose a new name.')
    const members = await Promise.all(proposal.noteIds.map(id => getNote(id)))
    if (members.some(note => !note)) throw new Error('A note was deleted. Refresh the Inbox.')
    await acceptProposal(proposal, { name, noteIds: [...selected] })
    const tag = await getTagByName(name)
    const actual = new Set(tag ? await getNoteIdsForTag(tag.id) : [])
    if (tag?.name !== name || actual.size !== selected.size || edits.noteIds.some(id => !actual.has(id))) {
      throw new Error('Could not verify the complete selection. Check the note tags before retrying.')
    }
  }

  // A partial acceptance can leave the exact cluster eligible. Persist its
  // reviewed key too, without recording a dismissal event for an acceptance.
  await dismissProposal(key)
  if (!await isDismissed(key)) {
    throw new Error(edits ? 'Tag applied, but the review was not saved.' : 'Could not verify dismissal.')
  }
  try {
    await logEvent(edits ? 'proposal_accept' : 'proposal_dismiss', { kind, key })
    return true
  } catch {
    // The action is already committed. Retrying it would duplicate writes.
    return false
  }
}

export type InboxState = {
  phase: 'waiting' | 'loading' | 'ready' | 'error'
  items: ClusterProposal[]
  pending?: string
  error?: string
}

// One scheduler per app shell. Changes invalidate outstanding work immediately;
// the engine does not support aborting a cluster computation already in flight.
export function createProposalInbox() {
  let state: InboxState = { phase: 'waiting', items: [] }
  const listeners = new Set<() => void>()
  let timer: ReturnType<typeof setTimeout> | undefined
  let generation = 0
  let enabled = false
  let earliest = 0
  let running = false
  let queued = false

  function publish(value: InboxState) {
    state = value
    listeners.forEach(listener => listener())
  }

  function invalidate() {
    generation++
    clearTimeout(timer)
    queued = false
  }

  async function compute() {
    if (!enabled || state.pending) return
    if (running) {
      queued = true
      return
    }
    const version = generation
    running = true
    publish({ phase: 'loading', items: state.items })
    try {
      const proposals = await computeProposals()
      if (generation === version) publish({ phase: 'ready', items: pendingClusters(proposals) })
    } catch {
      if (generation === version) publish({ phase: 'error', items: [], error: 'Could not load proposals.' })
    } finally {
      running = false
      if (queued) {
        queued = false
        void compute()
      }
    }
  }

  function refresh() {
    invalidate()
    if (!enabled || state.pending) return
    const wait = Math.max(0, earliest - Date.now())
    publish({ phase: wait ? 'waiting' : 'loading', items: wait ? [] : state.items })
    timer = setTimeout(() => void compute(), Math.max(100, wait))
  }

  function workspace(ready: boolean) {
    enabled = ready
    earliest = Date.now() + 5000
    if (ready) refresh()
    else {
      invalidate()
      publish({ phase: 'waiting', items: [], pending: state.pending })
    }
  }

  async function submit(proposal: ClusterProposal, edits?: ProposalEdits) {
    if (!enabled || state.pending || state.phase !== 'ready' || !state.items.includes(proposal)) return
    invalidate()
    publish({ ...state, pending: proposal.key, error: undefined })
    try {
      const logged = await resolveProposal(proposal, edits)
      publish({ phase: 'ready', items: state.items.filter(item => item.key !== proposal.key) })
      refresh()
      return { logged }
    } catch (error) {
      publish({
        phase: 'ready', items: state.items,
        error: error instanceof Error ? error.message : 'Could not complete this review.',
      })
    }
  }

  return {
    workspace, refresh, submit,
    read: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    stop() { enabled = false; invalidate() },
  }
}
