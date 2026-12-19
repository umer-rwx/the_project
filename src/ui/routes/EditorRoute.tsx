import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, FileText, Loader2, X } from 'lucide-react'
import { toast } from 'sonner'
import { saveNote } from '@/db/repositories'
import { useNote, useNoteTags, useNotes } from '@/db/hooks'
import { indexNote, removeTag } from '@/engine/api'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { errorMessage, showError } from '../lib/actions'
import { statusPercent, useEngineStatus } from '../lib/useEngineStatus'
import type { EngineStatus } from '../lib/useEngineStatus'
import { AddTagPopover } from '../components/AddTagPopover'
import { Badge, Card, Input, Kbd, Textarea } from '../components/primitives'

type SaveState = 'idle' | 'saving' | 'indexing' | 'indexed' | 'error'
type Draft = { title: string; body: string }

function statusLabel(state: SaveState, engine: EngineStatus): string {
  if (state === 'saving') return 'Saving...'
  if (state === 'indexing' || (state === 'indexed' && engine.queued > 0)) {
    return engine.queued > 0 ? `Indexing... (${engine.queued} queued)` : 'Indexing...'
  }
  if (state === 'indexed') return engine.modelReady ? 'Indexed' : 'Indexed · keyword only'
  if (state === 'error') return 'Save failed'
  return 'All changes saved'
}

async function persistDraft(
  id: string,
  nextDraft: Draft,
  onState: (state: SaveState) => void,
): Promise<void> {
  try {
    const saved = await saveNote({ id, title: nextDraft.title, body: nextDraft.body })
    onState('indexing')
    await indexNote(saved.id)
    onState('indexed')
  } catch (error) {
    onState('error')
    showError(errorMessage(error, 'Could not save note'), () => void persistDraft(id, nextDraft, onState))
  }
}

export function EditorRoute() {
  const { id } = useParams<{ id: string }>()
  const noteId = id ?? ''
  const note = useNote(noteId)
  const notes = useNotes()
  const noteTags = useNoteTags(noteId)
  const engine = useEngineStatus()

  const [draft, setDraft] = useState<Draft>({ title: '', body: '' })
  const [draftId, setDraftId] = useState<string | undefined>(undefined)
  const [saveState, setSaveState] = useState<SaveState>('idle')
  const suppressSave = useRef(false)
  const bodyRef = useRef<HTMLTextAreaElement>(null)

  // Load a note into local state only when the note id changes, so DB echoes of
  // our own autosave never clobber what the user is typing.
  useEffect(() => {
    if (!note || draftId === note.id) return
    suppressSave.current = true
    queueMicrotask(() => {
      setDraftId(note.id)
      setDraft({ title: note.title, body: note.body })
      setSaveState('idle')
    })
  }, [note, draftId])

  useEffect(() => {
    if (!draftId) return
    if (suppressSave.current) {
      suppressSave.current = false
      return
    }
    setSaveState('saving')
    const timer = window.setTimeout(() => void persistDraft(draftId, draft, setSaveState), 600)
    return () => window.clearTimeout(timer)
  }, [draft, draftId])

  useEffect(() => {
    const element = bodyRef.current
    if (!element) return
    element.style.height = 'auto'
    element.style.height = `${Math.max(240, element.scrollHeight)}px`
  }, [draft.body])

  async function removeTagFromNote(tagId: string, auto: boolean) {
    try {
      await removeTag(noteId, tagId, auto ? { reject: true } : undefined)
      toast.success(auto ? 'Auto tag rejected' : 'Tag removed')
    } catch (error) {
      showError(errorMessage(error, 'Could not remove tag'), () => void removeTagFromNote(tagId, auto))
    }
  }

  const missing = notes !== undefined && !notes.some((item) => item.id === noteId)
  const percent = statusPercent(engine.progress)

  return (
    <div className="flex h-full min-h-0">
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex shrink-0 items-center gap-2 border-b px-4 py-2">
          <Button variant="ghost" size="icon-sm" asChild>
            <Link to="/" aria-label="Back to all notes">
              <ArrowLeft />
            </Link>
          </Button>
          <span className="text-xs text-muted-foreground">All notes</span>
          <div className="ml-auto flex items-center gap-2">
            {!engine.modelReady ? (
              <span
                className="hidden text-[10px] text-muted-foreground sm:inline"
                title={`Model loading: ${Math.round(percent)}%`}
              >
                keyword only
              </span>
            ) : null}
            <span aria-live="polite" className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              {saveState === 'saving' || saveState === 'indexing' ? (
                <Loader2 className="size-3 animate-spin motion-reduce:animate-none" />
              ) : null}
              {statusLabel(saveState, engine)}
            </span>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {missing ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
              <FileText className="size-7 text-muted-foreground" />
              <p className="text-sm font-medium">Note not found</p>
              <Button variant="outline" size="sm" asChild>
                <Link to="/">Back to all notes</Link>
              </Button>
            </div>
          ) : !note ? (
            <p className="p-8 text-sm text-muted-foreground">Loading note…</p>
          ) : (
            <div className="mx-auto w-full max-w-3xl px-6 py-6">
              <Input
                value={draft.title}
                onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))}
                placeholder="Untitled"
                aria-label="Note title"
                className="h-auto border-0 bg-transparent px-0 text-2xl font-semibold tracking-tight shadow-none focus-visible:ring-0"
              />

              <div className="mt-3 flex min-h-7 flex-wrap items-center gap-1.5">
                {(noteTags ?? []).map((row) => {
                  if (!row.tag) return null
                  const auto = row.source === 'auto'
                  return (
                    <Badge key={row.tagId} variant={auto ? 'dashed' : 'solid'} className="pr-1">
                      #{row.tag.name}
                      {auto ? <span className="text-[10px] opacity-70">auto</span> : null}
                      <button
                        type="button"
                        onClick={() => void removeTagFromNote(row.tagId, auto)}
                        aria-label={`Remove tag ${row.tag.name}`}
                        className="ml-0.5 rounded-full p-0.5 hover:bg-black/10 dark:hover:bg-white/10"
                      >
                        <X className="size-3" />
                      </button>
                    </Badge>
                  )
                })}
                <AddTagPopover noteId={noteId} />
              </div>

              <p className="mt-2 text-[11px] text-muted-foreground">
                Tag suggestions arrive with the next day's work.
              </p>

              <Textarea
                ref={bodyRef}
                value={draft.body}
                onChange={(event) => setDraft((current) => ({ ...current, body: event.target.value }))}
                placeholder="Write something. Use [[ to link another note."
                aria-label="Note body"
                className="mt-5 min-h-60 resize-none overflow-hidden border-0 bg-transparent px-0 shadow-none focus-visible:ring-0"
              />

              <p className={cn('mt-3 text-[11px] text-muted-foreground')}>
                Changes save automatically. <Kbd>[[</Kbd> autocomplete arrives with the next day's
                work. Press <Kbd>⌘K</Kbd> to search your notes.
              </p>
            </div>
          )}
        </div>
      </div>

      <aside className="hidden w-64 shrink-0 border-l bg-muted/20 p-4 lg:block">
        <h2 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          Related
        </h2>
        <Card className="mt-3 border-dashed bg-transparent p-3 text-xs leading-relaxed text-muted-foreground shadow-none">
          Related notes arrive with the next day's work.
        </Card>
      </aside>
    </div>
  )
}
