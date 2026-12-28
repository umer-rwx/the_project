import { EditorRoute } from './EditorRoute'
import { Fragment, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useUiStore } from '../store'
import { DropdownMenu, ScrollArea } from 'radix-ui'
import { Check, FileText, List, ListCollapse, Loader2, Plus, Notebook } from 'lucide-react'
import { toast } from 'sonner'
import { useNoteTags, useNotes } from '@/db/hooks'
import type { Note } from '@/types'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { createNote, errorMessage, loadSample, showError } from '../lib/actions'
import type { LoadProgress } from '../lib/actions'
import { firstLine, relativeTime } from '../lib/format'
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, Kbd, ProgressBar } from '../components/primitives'

function NoteDetails({ note }: { note: Note }) {
  const noteTags = useNoteTags(note.id)
  const visible = (noteTags ?? []).filter(row => row.tag).slice(0, 4)
  return (
    <>
      <span className="mt-1 block truncate text-[.8125rem] text-muted-foreground">{firstLine(note.body)}</span>
      {visible.length > 0 && (
        <span className="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-muted-foreground">
          {visible.map(row => (
            <Badge key={row.tagId} variant={row.source === 'auto' ? 'dashed' : 'muted'}>
              #{row.tag?.name}
            </Badge>
          ))}
          {noteTags && noteTags.length > visible.length && (
            <Badge variant="muted">+{noteTags.length - visible.length}</Badge>
          )}
        </span>
      )}
    </>
  )
}

function NotesViewMenu() {
  const view = useUiStore(state => state.notesView)
  const setView = useUiStore(state => state.setNotesView)
  const label = `Notes list view: ${view}`
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button variant="ghost" size="sm" className="px-1.5 text-xs" aria-label={label} title={label}>
          {view === 'Compact' ? <List /> : <ListCollapse />} {view}
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={4} collisionPadding={8}
          className="z-50 min-w-36 rounded-md border bg-popover p-1 text-sm text-popover-foreground shadow-md">
          <DropdownMenu.RadioGroup value={view} aria-label="Notes list view"
            onValueChange={value => setView(value === 'Detailed' ? 'Detailed' : 'Compact')}>
            {['Compact', 'Detailed'].map(mode => (
              <DropdownMenu.RadioItem key={mode} value={mode}
                className="flex min-h-[max(var(--row-h),var(--target))] cursor-pointer items-center justify-between gap-3 rounded px-3 data-highlighted:bg-accent focus-visible:outline-ring">
                {mode}
                <DropdownMenu.ItemIndicator><Check className="size-4" /></DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

function NoteRows({ notes, activeId }: { notes: Note[]; activeId?: string }) {
  const navigate = useNavigate()
  const compact = useUiStore(state => state.notesView === 'Compact')
  const [today, setToday] = useState(() => new Date())

  // Use local calendar boundaries, including days with a clock change.
  useEffect(() => {
    const midnight = new Date().setHours(24, 0, 0, 0)
    const timer = window.setTimeout(() => setToday(new Date()), midnight - Date.now())
    return () => window.clearTimeout(timer)
  }, [today])

  const start = (daysAgo: number) => new Date(today.getFullYear(), today.getMonth(), today.getDate() - daysAgo).getTime()
  const [day, yesterday, week] = [0, 1, 7].map(start)
  const group = (time: number) => time >= day ? 'Today' : time >= yesterday ? 'Yesterday'
    : time >= week ? 'Previous 7 days' : 'Earlier'

  return notes.map((note, i) => {
    const title = note.title.trim() || 'Untitled'
    const heading = compact && group(note.updatedAt)
    return (
      <Fragment key={note.id}>
        {heading && (!i || group(notes[i - 1].updatedAt) !== heading) && (
          <h2 className="px-4 pt-4 pb-1 text-xs font-medium text-muted-foreground">{heading}</h2>
        )}
        <button type="button" aria-current={activeId === note.id ? 'page' : undefined}
          onClick={() => navigate(`/n/${note.id}`)} title={title}
          className={cn('note-row group block w-full px-4 text-left hover:bg-muted aria-current-page:bg-accent',
            compact && 'note-row-compact')}>
          <span className="flex items-baseline justify-between gap-2">
            <span className="min-w-0 line-clamp-2 wrap-anywhere group-focus-visible:line-clamp-none">{title}</span>
            {!compact && <span className="shrink-0 text-xs text-muted-foreground">{relativeTime(note.updatedAt)}</span>}
          </span>
          {!compact && <NoteDetails note={note} />}
        </button>
      </Fragment>
    )
  })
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
        <CardTitle className="text-lg">{busy ? 'Preparing your workspace' : 'Start your workspace'}</CardTitle>
        <CardDescription>{busy ? 'You can open notes while indexing continues.' : 'Write your first note or explore 120 linked sample notes.'}</CardDescription>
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
          <div className="flex shrink-0 items-center gap-1">
            <NotesViewMenu />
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
          </div>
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
                <NoteRows notes={notes} activeId={id} />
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
            <div className="workspace-start w-full max-w-xl">
              <p className="editorial text-3xl font-semibold">Pick up where you left off</p>
              <p className="mt-2 text-sm text-muted-foreground">Open a recent note or press <Kbd>Ctrl/⌘ K</Kbd> to search your workspace.</p>
              <div className="mt-7 divide-y border-y">
                {notes.slice(0, 4).map(note => (
                  <button key={note.id} onClick={() => navigate('/n/' + note.id)} className="flex w-full items-center gap-4 py-4 text-left hover:text-primary">
                    <FileText className="size-4 shrink-0 text-primary" />
                    <span className="min-w-0 flex-1 truncate font-medium">{note.title || 'Untitled'}</span>
                    <span className="text-xs text-muted-foreground">{relativeTime(note.updatedAt)}</span>
                  </button>
                ))}
              </div>
              <Button className="mt-6" onClick={() => void create()} disabled={busy}><Plus /> New note</Button>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
