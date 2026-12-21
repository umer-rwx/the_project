import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Check, X } from 'lucide-react'
import type { TagSuggestion } from '@/engine/api'
import { useTags } from '@/db/hooks'
import { useUiStore } from '../store'
import { canAutoApply, decideSuggestion, loadSuggestions, suggestionKey } from '../lib/tagSuggestions'
import { offerUndo } from '../lib/autoTagToast'
import { Badge } from './primitives'
import { SuggestionWhy } from './SuggestionWhy'

type Props = {
  noteId: string
  title: string
  restoredEmbedding?: Float32Array
  isCurrent: () => boolean
  onAuto: (item: TagSuggestion) => void
}

export function TagSuggestions({ noteId, title, restoredEmbedding, isCurrent, onAuto }: Props) {
  const auto = useUiStore(state => state.autoTag)
  const tags = useTags()
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ key: string; items: TagSuggestion[]; error?: string }>()
  const [actionFailed, setActionFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const mounted = useRef(false)
  const acting = useRef(false)
  const dismissed = useRef(new Set<string>())
  const shown = useRef(new Set<string>())
  const applied = useRef(new Set<string>())
  const focusNext = useRef<number | null>(null)
  const group = useRef<HTMLDivElement>(null)
  const key = JSON.stringify([auto, attempt, tags?.map(tag => [tag.id, tag.noteCount])])

  useLayoutEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  useLayoutEffect(() => {
    if (!tags || busy || actionFailed) return
    // IndexedDB may publish the restored vector after the worker becomes ready.
    if (restoredEmbedding && !restoredEmbedding.length) return
    let cancelled = false
    const current = () => !cancelled && !acting.current && isCurrent() &&
      auto === useUiStore.getState().autoTag
    async function refresh() {
      try {
        const items = await loadSuggestions(noteId, current, dismissed.current, shown.current)
        if (!items || !current()) return
        const manual: TagSuggestion[] = []
        for (const item of items) {
          if (!current()) return
          const id = suggestionKey(item)
          if (!auto || !canAutoApply(item)) {
            manual.push(item)
            continue
          }
          // Tag count updates can refresh this list. Never cascade through
          // further batches of confident tags for the same indexed draft.
          if (applied.current.has(id) || applied.current.size >= 3) continue
          const row = await decideSuggestion(noteId, item, 'auto', current)
          if (row) {
            applied.current.add(id)
            if (mounted.current) onAuto(item)
            offerUndo(row, item.name, title)
          }
        }
        if (current()) setResult({ key, items: manual })
      } catch {
        if (current()) setResult({ key, items: [], error: 'Could not load or apply suggestions.' })
      }
    }
    void refresh()
    return () => { cancelled = true }
  }, [noteId, title, restoredEmbedding, tags, auto, busy, actionFailed, key, isCurrent, onAuto])

  useLayoutEffect(() => {
    if (busy || focusNext.current === null || result?.key !== key) return
    const buttons = group.current?.querySelectorAll<HTMLButtonElement>('[data-accept]')
    if (buttons?.length) buttons[Math.min(focusNext.current, buttons.length - 1)].focus()
    focusNext.current = null
  }, [busy, result, key])

  async function decide(item: TagSuggestion, accept: boolean, index: number) {
    if (acting.current || !isCurrent()) return
    if (group.current?.contains(document.activeElement)) focusNext.current = index
    acting.current = true
    setBusy(true)
    const id = suggestionKey(item)
    try {
      await decideSuggestion(noteId, item, accept ? 'accepted' : 'reject',
        () => mounted.current && isCurrent())
      dismissed.current.add(id)
      setResult(previous => previous && {
        ...previous, items: previous.items.filter(value => suggestionKey(value) !== id),
      })
    } catch {
      setActionFailed(true)
    } finally {
      acting.current = false
      setBusy(false)
    }
  }

  function keyboard(event: KeyboardEvent<HTMLSpanElement>, index: number, item: TagSuggestion) {
    if (event.key === 'Backspace') {
      event.preventDefault()
      void decide(item, false, index)
    } else if (event.altKey && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault()
      const buttons = group.current?.querySelectorAll<HTMLButtonElement>('[data-accept]')
      if (buttons?.length) {
        const step = event.key === 'ArrowDown' ? 1 : -1
        buttons[(index + step + buttons.length) % buttons.length].focus()
      }
    }
  }

  if (actionFailed || (result?.key === key && result.error)) {
    return (
      <p role="alert" className="mt-2 text-xs text-muted-foreground">
        {actionFailed ? 'Could not update this suggestion.' : result?.error}{' '}
        <button type="button" className="underline" onClick={() => {
          setActionFailed(false)
          setAttempt(value => value + 1)
        }}>Retry</button>
      </p>
    )
  }
  if (result?.key !== key) {
    return <p role="status" className="mt-2 text-xs text-muted-foreground">Checking tags…</p>
  }
  if (!result.items.length) return <span role="status" className="sr-only">No pending suggestions</span>
  return (
    <div ref={group} className="mt-4 flex flex-wrap items-center gap-2" role="group" aria-label="Tag suggestions">
      <span className="text-xs text-muted-foreground">Suggested tags</span>
      {result.items.map((item, index) => {
        const confident = item.band === 'confident'
        const label = item.kind === 'new' ? `Create “${item.name}”?` : `#${item.name}`
        return (
          <Badge key={suggestionKey(item)} variant="outline"
            onKeyDown={event => keyboard(event, index, item)} className={confident ? 'gap-2 border-primary px-2 py-1 text-primary' : 'gap-2 border-input px-2 py-1'}>
            <button type="button" data-accept disabled={busy} onClick={() => void decide(item, true, index)}
              aria-label={`Accept ${label}${confident ? ', confident' : ''}`}
              aria-keyshortcuts="Enter Backspace Alt+ArrowUp Alt+ArrowDown"
              className="flex min-w-0 max-w-full flex-wrap items-center gap-1 rounded">
              {confident && <span aria-hidden="true" title="Confident">Confident</span>}
              <span className="truncate">{label}</span>
              <Check className="size-3.5 shrink-0" />
            </button>
            <button type="button" disabled={busy} onClick={() => void decide(item, false, index)}
              aria-label={`Reject ${item.name}`} className="rounded hover:bg-black/10">
              <X className="size-3.5" />
            </button>
            <SuggestionWhy item={item} />
          </Badge>
        )
      })}
    </div>
  )
}
