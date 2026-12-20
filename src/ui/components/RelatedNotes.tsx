import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { useTags } from '@/db/hooks'
import { logEvent } from '@/db/repositories'
import { relatedNotes, type Related } from '@/engine/api'
import type { Note } from '@/types'
import { showError } from '../lib/actions'
import { openRelated, requestRelated } from '../lib/relatedNotes'
import { linksIn, type linkTargets } from '../lib/wikilinks'
import { Badge, Card, ProgressBar } from './primitives'

type Props = {
  noteId: string
  notes: Note[]
  targets: ReturnType<typeof linkTargets>
  body: string
  current: () => boolean
  insert: (title: string) => void
}

export function RelatedNotes({ noteId, notes, targets, body, current, insert }: Props) {
  const navigate = useNavigate()
  const tags = useTags()
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ rows?: Related[]; failed?: boolean }>()

  useEffect(() => {
    // Recheck on background index updates and changes to shared tags.
    return requestRelated(noteId, relatedNotes, current,
      rows => setResult({ rows }), () => setResult({ failed: true }))
  }, [noteId, current, notes, tags, attempt])

  if (!result) return <p role="status" className="mt-3 text-xs text-muted-foreground">Finding related notes…</p>
  if (result.failed) return (
    <p role="alert" className="mt-3 text-xs text-muted-foreground">
      Could not load related notes.{' '}
      <button className="underline" type="button" onClick={() => {
        setResult(undefined)
        setAttempt(value => value + 1)
      }}>Retry</button>
    </p>
  )

  const byId = new Map(notes.map(note => [note.id, note]))
  const rows = result.rows?.filter(row => byId.has(row.noteId)) ?? []
  if (!rows.length) return (
    <Card className="mt-3 border-dashed bg-transparent p-3 text-xs leading-relaxed text-muted-foreground shadow-none">
      No related notes yet. Notes with similar content will appear here.
    </Card>
  )

  const outgoing = new Set(linksIn(body).map(link => link.name))
  const names = new Map(tags?.map(tag => [tag.id, tag.name]))
  return (
    <ol className="mt-2 divide-y">
      {rows.map((row, index) => {
        const note = byId.get(row.noteId)!
        const title = note.title || 'Untitled'
        const name = note.title.toLowerCase()
        const unique = targets.get(name)?.id === note.id
        const linked = unique && outgoing.has(name)
        const percent = Math.round(row.sim * 100)
        return (
          <li key={note.id} className="space-y-2 py-3">
            <button type="button" className="block w-full truncate rounded text-left text-sm font-medium hover:underline"
              title={title} onClick={() => {
                if (current()) openRelated(noteId, note.id, index + 1, logEvent, navigate,
                  () => showError('Could not record related note visit'))
              }}>{title}</button>
            <div className="flex items-center gap-2 text-[11px] tabular-nums text-muted-foreground">
              <ProgressBar value={percent} />
              <span><span className="sr-only">Similarity </span>{percent}%</span>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {row.sharedTagIds.map(id => names.has(id) && (
                <Badge key={id} variant="muted" className="truncate">#{names.get(id)}</Badge>
              ))}
              {row.linked && !linked && <span className="text-[11px] text-muted-foreground">Backlink</span>}
              <Button variant="outline" size="sm" className="ml-auto h-6 px-2 text-xs"
                disabled={linked || !unique} aria-label={`${linked ? 'Linked to' : 'Link to'} ${title}`}
                onClick={() => { if (current() && unique && !linked) insert(note.title) }}>
                {linked ? 'Linked' : 'Link'}
              </Button>
            </div>
            {!unique && <p className="text-[11px] text-muted-foreground">A unique, linkable title is required.</p>}
          </li>
        )
      })}
    </ol>
  )
}
