import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import { Popover } from 'radix-ui'
import { Plus, Tag as TagIcon } from 'lucide-react'
import { toast } from 'sonner'
import {
  applyTag,
  createTag,
  matchTagName,
} from '@/engine/api'
import type { Tag } from '@/types'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { errorMessage, showError } from '../lib/actions'
import { Badge, Input } from './primitives'

type MatchRow = { kind: 'lexical' | 'similar'; tag: Tag; sim?: number }
type Row = MatchRow | { kind: 'create'; name: string }

export function AddTagPopover({ noteId }: { noteId: string }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [matches, setMatches] = useState<MatchRow[]>([])
  const [active, setActive] = useState(0)
  const [busy, setBusy] = useState(false)
  const seqRef = useRef(0)

  useEffect(() => {
    const typed = query.trim()
    if (!typed) {
      // The input handler clears the results when the query becomes empty.
      seqRef.current += 1
      return
    }

    const seq = ++seqRef.current
    const timer = window.setTimeout(() => {
      void matchTagName(typed)
        .then((result) => {
          if (seq !== seqRef.current) return
          setMatches([
            ...result.lexical.map((tag): MatchRow => ({ kind: 'lexical', tag })),
            ...result.similar.map((item): MatchRow => ({
              kind: 'similar',
              tag: item.tag,
              sim: item.sim,
            })),
          ])
          setActive(0)
        })
        .catch((error: unknown) => {
          if (seq === seqRef.current) showError(errorMessage(error, 'Tag lookup failed'))
        })
    }, 100)

    return () => window.clearTimeout(timer)
  }, [query])

  function changeOpen(next: boolean) {
    setOpen(next)
    if (!next) {
      seqRef.current += 1
      setQuery('')
      setMatches([])
      setActive(0)
    }
  }

  function handleQueryChange(next: string) {
    setQuery(next)
    if (!next.trim()) {
      seqRef.current += 1
      setMatches([])
      setActive(0)
    }
  }

  async function pick(row: Row) {
    const name = row.kind === 'create' ? row.name.trim() : row.tag.name
    if (!name || busy) return

    setBusy(true)
    try {
      const tag = row.kind === 'create' ? await createTag(name) : row.tag
      await applyTag(noteId, tag.id, 'manual')
      toast.success(`Tagged #${tag.name}`)
      changeOpen(false)
    } catch (error) {
      showError(errorMessage(error, 'Could not add tag'), () => void pick(row))
    } finally {
      setBusy(false)
    }
  }

  function handleKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    const typed = query.trim()
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActive((index) => Math.min(index + 1, rows.length - 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((index) => Math.max(index - 1, 0))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      if ((event.metaKey || event.ctrlKey) && typed) {
        const createRow = rows.find((row) => row.kind === 'create')
        if (createRow) void pick(createRow)
        return
      }
      const row = rows[active]
      if (row) void pick(row)
    }
  }

  const typed = query.trim()
  const rows: Row[] = [
    ...matches,
    ...(typed ? [{ kind: 'create' as const, name: typed }] : []),
  ]

  return (
    <Popover.Root open={open} onOpenChange={changeOpen}>
      <Popover.Trigger asChild>
        <Button variant="outline" size="icon-xs" aria-label="Add tag" title="Add tag">
          <Plus />
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          className="z-50 w-72 rounded-lg border bg-popover p-2 shadow-lg"
        >
          <Input
            autoFocus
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

            {rows.map((row, index) => (
              <button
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

          <p className="mt-2 border-t pt-2 text-[10px] text-muted-foreground">
            ↵ pick first row · ⌘/Ctrl+↵ create
          </p>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
