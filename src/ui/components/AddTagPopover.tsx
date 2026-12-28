import { useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import { Popover } from 'radix-ui'
import { Plus, Tag as TagIcon } from 'lucide-react'
import { toast } from 'sonner'
import {
  createTag,
  matchTagName,
} from '@/engine/api'
import { addManualTag } from '../lib/tagSuggestions'
import { useNoteTags } from '@/db/hooks'
import { slugify } from '@/lib/text'
import { scheduleMatch, tagRows, type TagRow } from '../lib/tagMatching'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { errorMessage, showError } from '../lib/actions'
import { Badge, Input } from './primitives'

export function AddTagPopover({ noteId }: { noteId: string }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const assigned = useNoteTags(noteId)
  const [matches, setMatches] = useState<Awaited<ReturnType<typeof matchTagName>>>()
  const [failure, setFailure] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [active, setActive] = useState(0)
  const [busy, setBusy] = useState(false)
  const saving = useRef(false)
  const typed = query.trim()
  const slug = slugify(typed)
  const pending = Boolean(slug && !failure && (!matches || !assigned))
  const duplicate = assigned?.some(row => row.tag?.name === slug)
  const rows = matches && assigned && !duplicate
    ? tagRows(typed, matches, new Set(assigned.map(row => row.tagId)))
    : []
  const similar = matches?.similar[0]?.tag

  useLayoutEffect(() => {
    if (!open || !slug) return
    return scheduleMatch(matchTagName, query.trim(), setMatches, error => {
      setFailure(errorMessage(error, 'Tag lookup failed'))
    })
  }, [open, query, slug, attempt])

  function handleQueryChange(next: string) {
    setQuery(next)
    setMatches(undefined)
    setFailure('')
    setActive(0)
  }

  function changeOpen(next: boolean) {
    setOpen(next)
    if (!next) handleQueryChange('')
  }

  async function pick(row: TagRow) {
    if (saving.current || pending || duplicate || !assigned) return
    saving.current = true
    setBusy(true)
    try {
      const tag = row.kind === 'create' ? await createTag(row.name) : row.tag
      if (!await addManualTag(noteId, tag.id)) {
        toast.info('Tag already applied or note unavailable')
        return
      }
      toast.success(`Tagged #${tag.name}`)
      changeOpen(false)
    } catch (error) {
      showError(errorMessage(error, 'Could not add tag'))
    } finally {
      saving.current = false
      setBusy(false)
    }
  }

  function handleKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || !rows.length) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const delta = event.key === 'ArrowDown' ? 1 : -1
      const next = Math.max(0, Math.min(active + delta, rows.length - 1))
      setActive(next)
      document.getElementById(`tag-match-${next}`)?.scrollIntoView({ block: 'nearest' })
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const row = event.metaKey || event.ctrlKey
        ? rows.find(item => item.kind === 'create')
        : rows[active]
      if (row) void pick(row)
    }
  }

  return (
    <Popover.Root open={open} onOpenChange={changeOpen}>
      <Popover.Trigger asChild>
        <Button variant="outline" size="sm" className="gap-1 px-2 text-xs" aria-label="Add tag" title="Add tag">
          <Plus /> Add tag
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content aria-label="Add a tag"
          align="start"
          sideOffset={6}
          className="z-50 w-72 max-w-[94vw] rounded-lg border bg-popover p-2 shadow-lg"
        >
          <Input
            autoFocus
            disabled={busy}
            aria-busy={pending || busy}
            value={query}
            onChange={(event) => handleQueryChange(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Find or create a tag…"
            aria-label="Tag name"
          />

          <div className="mt-2 max-h-60 overflow-y-auto">
            {!typed ? (
              <p className="px-1 py-2 text-xs text-muted-foreground">
                Type a name to find a tag or create one.
              </p>
            ) : null}

            <div role="status" className="text-xs text-muted-foreground">
              {failure ? (
                <p>{failure} <button type="button" className="underline" onClick={() => {
                  setFailure('')
                  setAttempt(n => n + 1)
                }}>Retry</button></p>
              ) : typed && !slug ? 'Enter a tag containing letters or numbers.'
                : duplicate ? 'Tag already applied.'
                : pending ? 'Finding tags…'
                : busy ? 'Adding tag…'
                : similar && rows.some(row => row.kind === 'create') ? `Similar to #${similar.name}`
                : null}
            </div>

            {rows.map((row, index) => (
              <button
                id={`tag-match-${index}`}
                key={row.kind === 'create' ? 'create' : `${row.kind}-${row.tag.id}`}
                type="button"
                disabled={busy}
                onMouseEnter={() => setActive(index)}
                onClick={() => void pick(row)}
                className={cn(
                  'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs',
                  'disabled:opacity-50',
                  index === active && 'bg-accent text-accent-foreground',
                )}
              >
                <TagIcon className="size-3.5 shrink-0 text-muted-foreground" />
                {row.kind === 'create' ? (
                  <span className="min-w-0 flex-1 truncate">Create "{row.name}"</span>
                ) : (
                  <>
                    <span className="min-w-0 flex-1 truncate">#{row.tag.name}</span>
                    {row.kind === 'similar' ? (
                      <Badge variant="muted" className="shrink-0">
                        similar {typeof row.sim === 'number' ? row.sim.toFixed(2) : ''}
                      </Badge>
                    ) : null}
                  </>
                )}
              </button>
            ))}
          </div>

          <p className="mt-2 border-t pt-2 text-xs text-muted-foreground">
            ↵ pick first row · ⌘/Ctrl+↵ create
          </p>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
