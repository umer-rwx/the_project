import { EditorRoute } from './EditorRoute'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ScrollArea } from 'radix-ui'
import { FileText, Loader2, Plus, Notebook } from 'lucide-react'
import { toast } from 'sonner'
import { useNoteTags, useNotes } from '@/db/hooks'
import type { Note } from '@/types'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { createNote, errorMessage, loadSample, showError } from '../lib/actions'
import type { LoadProgress } from '../lib/actions'
import { firstLine, relativeTime } from '../lib/format'
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, Kbd, ProgressBar } from '../components/primitives'

function NoteRow({ active, note, onSelect }: { active: boolean; note: Note; onSelect: () => void }) {
  const noteTags = useNoteTags(note.id)
  const visible = (noteTags ?? []).filter((row) => row.tag).slice(0, 4)

  return (
    <button
      type="button"
      aria-current={active ? 'page' : undefined}
      onClick={onSelect}
      className="note-row block w-full aria-current-page:bg-accent border-b px-4 text-left hover:bg-muted"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="min-w-0 note-title truncate">{note.title || 'Untitled'}</span>
        <span className="shrink-0 text-xs text-muted-foreground">
          {relativeTime(note.updatedAt)}
        </span>
      </div>
      <p className="mt-1 truncate text-[.8125rem] text-muted-foreground">{firstLine(note.body)}</p>
      {visible.length > 0 ? (
        <div className="mt-1 flex flex-wrap gap-x-2 gap-y-1">
          {visible.map((row) => (
            <Badge key={row.tagId} variant={row.source === 'auto' ? 'dashed' : 'solid'}>
              #{row.tag?.name}
            </Badge>
          ))}
          {(noteTags?.length ?? 0) > visible.length ? (
            <Badge variant="muted">+{(noteTags?.length ?? 0) - visible.length}</Badge>
          ) : null}
        </div>
      ) : null}
    </button>
  )
}

function Onboarding({
  busy,
  progress,
  onCreate,
  onLoad,
}: {
  busy: boolean
  progress: LoadProgress | null
  onCreate: () => void
  onLoad: () => void
}) {
  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <span className="mb-1 flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Notebook className="size-4" />
        </span>
        <CardTitle className="text-lg">Start your workspace</CardTitle>
        <CardDescription>Write your first note or explore 120 linked sample notes.</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex flex-wrap gap-2">
          <Button onClick={onLoad} disabled={busy}>
            {busy ? <Loader2 className="animate-spin motion-reduce:animate-none" /> : null}
            Load sample workspace
          </Button>
          <Button variant="outline" onClick={onCreate} disabled={busy}>
            New note
          </Button>
        </div>
        {progress && progress.total > 0 ? (
          <div className="mt-4" role="status">
            <ProgressBar value={(progress.done / progress.total) * 100} />
            <p className="mt-1.5 text-xs text-muted-foreground">
              Indexing {progress.done} of {progress.total} notes…
            </p>
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}

export function NotesRoute() {
  const navigate = useNavigate()
  const { id } = useParams()
  const notes = useNotes()
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<LoadProgress | null>(null)

  async function create() {
    try {
      const note = await createNote()
      navigate(`/n/${note.id}`)
    } catch (error) {
      showError(errorMessage(error, 'Could not create note'), () => void create())
    }
  }

  async function load() {
    setBusy(true)
    setProgress(null)
    try {
      await loadSample((value) => setProgress(value))
      toast.success('Sample workspace loaded')
    } catch (error) {
      showError(errorMessage(error, 'Could not load sample workspace'), () => void load())
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="@container flex h-full min-h-0">
      <section aria-label="Notes" className={cn('w-full min-w-0 shrink-0 flex-col border-r @min-[48rem]:flex @min-[48rem]:w-(--notes-width)',
        id || notes?.length === 0 || busy ? 'hidden' : 'flex')}>
        <header className="flex shrink-0 items-center justify-between gap-2 border-b min-h-16 px-4 py-2.5">
          <div className="min-w-0">
            <h1 tabIndex={-1} data-route-focus={!id || undefined} className="truncate text-base font-semibold tracking-tight">All notes</h1>
            <p className="text-xs text-muted-foreground">
              {notes?.length ?? 0} {notes?.length === 1 ? 'note' : 'notes'}
            </p>
          </div>
          <Button
            variant="default"
            size="icon-sm"
            onClick={() => void create()}
            disabled={busy}
            aria-label="New note"
            title="New note"
          >
            <Plus />
          </Button>
        </header>

        <ScrollArea.Root className="min-h-0 flex-1 overflow-hidden">
          <ScrollArea.Viewport className="h-full w-full [&>div]:!block [&>div]:w-full">
            <div className="min-w-0">
              {notes === undefined ? (
                <p role="status" className="px-2 py-6 text-center text-xs text-muted-foreground">Loading notes…</p>
              ) : notes.length === 0 ? (
                <p className="px-2 py-6 text-center text-xs text-muted-foreground">
                  No notes yet. Create one to get started.
                </p>
              ) : (
                notes.map((note) => (
                  <NoteRow active={id === note.id} key={note.id} note={note} onSelect={() => navigate(`/n/${note.id}`)} />
                ))
              )}
            </div>
          </ScrollArea.Viewport>
          <ScrollArea.Scrollbar
            orientation="vertical"
            className="flex w-2 touch-none select-none p-0.5"
          >
            <ScrollArea.Thumb className={cn('relative flex-1 rounded-full bg-input')} />
          </ScrollArea.Scrollbar>
        </ScrollArea.Root>
      </section>

      {id ? (
        <section className="@container min-w-0 flex-1" aria-label="Editor"><EditorRoute /></section>
      ) : (
        <section className={cn('min-w-0 flex-1 items-center justify-center overflow-y-auto p-3 sm:p-8 @min-[48rem]:flex',
          notes?.length === 0 || busy ? 'flex' : 'hidden')}>
          {notes === undefined ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : busy || notes.length === 0 ? (
            <Onboarding
              busy={busy}
              progress={progress}
              onCreate={() => void create()}
              onLoad={() => void load()}
            />
          ) : (
            <div className="flex max-w-sm flex-col items-center gap-2 text-center text-muted-foreground">
              <FileText className="size-7" />
              <p className="text-sm font-medium text-foreground">Select a note</p>
              <p className="text-xs">
                Choose a note from the list, or press <Kbd>Ctrl/⌘ K</Kbd> to search all of them.
              </p>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
