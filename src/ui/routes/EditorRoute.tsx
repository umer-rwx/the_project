import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AlertDialog } from 'radix-ui'
import { ArrowLeft, PanelRight, Check, FileText, Loader2, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { saveNote } from '@/db/repositories'
import { useNote, useNoteTags, useNotes } from '@/db/hooks'
import { indexNote, type TagSuggestion } from '@/engine/api'
import type { Note, NoteTag } from '@/types'
import { hashText } from '@/lib/text'
import { changeAssignedTag, deleteAfterTags } from '../lib/tagSuggestions'
import { TagSuggestions } from '../components/TagSuggestions'
import { SuggestionWhy } from '../components/SuggestionWhy'
import { Button } from '@/components/ui/button'
import { RelatedNotes } from '../components/RelatedNotes'
import { WikilinkEditor, type LinkEditor } from '../components/WikilinkEditor'
import { linkTargets } from '../lib/wikilinks'
import { errorMessage, showError } from '../lib/actions'
import { useEngineStatus } from '../lib/useEngineStatus'
import { editorSession } from '../lib/editorSession'
import { AddTagPopover } from '../components/AddTagPopover'
import { Badge, Input, Kbd } from '../components/primitives'

const labels = {
  idle: 'All changes saved', saving: 'Saving...', saved: 'Saved',
  indexing: 'Saved · Indexing...', indexed: 'Indexed',
  'save-error': 'Save failed', 'index-error': 'Saved · Indexing failed',
  deleting: 'Deleting...', deleted: 'Deleted',
}

export function EditorRoute() {
  const { id = '' } = useParams<{ id: string }>()
  const note = useNote(id)
  const notes = useNotes()
  if (note?.id !== id) {
    if (!notes || notes.some(item => item.id === id)) {
      return <p role="status" className="p-8 text-sm text-muted-foreground">Loading note…</p>
    }
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
        <FileText className="size-7 text-muted-foreground" />
        <p role="alert" className="text-sm font-medium">Note not found</p>
        <Button variant="outline" size="sm" asChild>
          <Link to="/">Back to all notes</Link>
        </Button>
      </div>
    )
  }
  return <Editor key={id} noteId={id} initial={note} notes={notes} />
}

function Editor({ noteId, initial, notes }: { noteId: string; initial: Note; notes?: Note[] }) {
  const navigate = useNavigate()
  const noteTags = useNoteTags(noteId)
  const engine = useEngineStatus()
  const [session] = useState(() => editorSession(noteId, initial, {
    save: saveNote, index: indexNote, remove: deleteAfterTags, report: showError,
  }))
  const snapshot = useSyncExternalStore(session.subscribe, session.read)
  const { draft, status: saveState } = snapshot
  const [reasons, setReasons] = useState<Record<string, TagSuggestion>>({})
  const onAuto = useCallback((item: TagSuggestion) => {
    const id = item.tagId
    if (id) setReasons(previous => ({ ...previous, [id]: item }))
  }, [])
  const isCurrent = useCallback(() => session.read() === snapshot, [session, snapshot])
  // A reopened note may still be waiting for startup indexing.
  const indexed = saveState === 'indexed' || (saveState === 'idle' && initial.embedding &&
    initial.textHash === hashText(draft.title + '\n' + draft.body))
  const deleting = saveState === 'deleting' || saveState === 'deleted'
  const [showRelated, setShowRelated] = useState(true)
  const [confirming, setConfirming] = useState(false)
  const titleRef = useRef<HTMLInputElement>(null)
  const bodyRef = useRef<LinkEditor>(null)
  const targets = linkTargets(notes ?? [], noteId, draft.title)

  useEffect(() => {
    if (document.activeElement?.matches('main, body')) titleRef.current?.focus()
  }, [noteId])

  async function deleteCurrent() {
    try {
      if (!await session.remove()) return
      toast.success('Note deleted')
      navigate('/', { replace: true })
    } catch (error) {
      setConfirming(false)
      showError(errorMessage(error, 'Could not delete note'))
    }
  }

  async function updateTag(row: NoteTag, action: 'confirm' | 'remove') {
    try {
      if (!await changeAssignedTag(row, action)) return
      if (action === 'confirm') toast.success('Tag confirmed')
      else toast.success(row.source === 'auto' ? 'Auto tag rejected' : 'Tag removed')
    } catch (error) {
      showError(errorMessage(error, 'Could not update tag'), () => void updateTag(row, action))
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto @min-[56rem]:flex-row @min-[56rem]:overflow-hidden">
      <div className="flex min-w-0 shrink-0 flex-col @min-[56rem]:flex-1 @min-[56rem]:overflow-hidden">
        <header className="flex shrink-0 flex-wrap items-center gap-2 min-h-16 border-b px-4 py-2">
          <Button variant="ghost" size="icon-sm" asChild>
            <Link to="/" aria-label="Back to all notes">
              <ArrowLeft />
            </Link>
          </Button>
          <span className="text-xs text-muted-foreground">All notes</span>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {!engine.modelReady ? (
              <span
                className="hidden text-xs text-muted-foreground sm:inline"
                title={engine.queued ? 'Preparing semantic search…' : 'Retry MiniLM in the sidebar'}
              >
                keyword only
              </span>
            ) : null}
            <span aria-live="polite" className="flex items-center gap-1.5 text-xs text-muted-foreground">
              {saveState === 'saving' || saveState === 'indexing' ? (
                <Loader2 className="size-3 animate-spin motion-reduce:animate-none" />
              ) : null}
              {saveState === 'indexed' && !engine.modelReady ? 'Saved' : labels[saveState]}
            </span>
            <Button variant="ghost" size="sm" aria-expanded={showRelated} aria-controls="related-panel"
              title={showRelated ? 'Hide related notes' : 'Show related notes'}
              onClick={() => setShowRelated(value => !value)}>
              <PanelRight /> {showRelated ? 'Hide related' : 'Show related'}
            </Button>
            <AlertDialog.Root open={confirming} onOpenChange={open => {
              if (!deleting) setConfirming(open)
            }}>
              <AlertDialog.Trigger asChild>
                <Button variant="ghost" size="icon-sm" disabled={deleting}
                  aria-label="Delete note" title="Delete note" className="text-destructive">
                  <Trash2 />
                </Button>
              </AlertDialog.Trigger>
              <AlertDialog.Portal>
                <AlertDialog.Overlay className="fixed inset-0 z-40 bg-black/40" />
                <AlertDialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90dvh] overflow-y-auto w-[min(400px,92vw)] -translate-x-1/2 -translate-y-1/2 rounded-xl border bg-popover p-5 text-popover-foreground shadow-xl">
                  <AlertDialog.Title className="font-semibold">Delete note?</AlertDialog.Title>
                  <AlertDialog.Description className="mt-2 break-words text-sm text-muted-foreground">
                    “{draft.title.trim() || 'Untitled'}” will be permanently deleted. This cannot be undone.
                  </AlertDialog.Description>
                  <div className="mt-5 flex flex-wrap justify-end gap-2">
                    <AlertDialog.Cancel asChild>
                      <Button variant="outline" size="sm" disabled={deleting}>Cancel</Button>
                    </AlertDialog.Cancel>
                    <Button variant="destructive" size="sm" disabled={deleting} onClick={deleteCurrent}>
                      {deleting ? 'Deleting...' : 'Delete note'}
                    </Button>
                  </div>
                </AlertDialog.Content>
              </AlertDialog.Portal>
            </AlertDialog.Root>
          </div>
        </header>

        <div className="min-h-0 @min-[56rem]:flex-1 @min-[56rem]:overflow-y-auto">
            <div className="document mx-auto w-full">
              <Input
                ref={titleRef}
                value={draft.title}
                onChange={(event) => session.edit({ title: event.target.value })}
                placeholder="Untitled"
                aria-label="Note title"
                className="document-title h-auto border-0 bg-transparent px-0 font-semibold tracking-tight shadow-none focus-visible:ring-0"
              />

              <div className="mt-1.5 flex min-h-7 flex-wrap items-center gap-1.5">
                {(noteTags ?? []).map((row) => {
                  if (!row.tag) return null
                  const auto = row.source === 'auto'
                  return (
                    <Badge key={row.tagId} variant={auto ? 'dashed' : 'solid'} className="pr-1">
                      #{row.tag.name}
                      {auto && (
                        <>
                          <span className="text-xs font-medium">auto</span>
                          {reasons[row.tagId] && <SuggestionWhy item={reasons[row.tagId]} />}
                          <button type="button" aria-label={`Confirm #${row.tag.name}`}
                            className="rounded-full p-0.5 hover:bg-black/10"
                            onClick={() => void updateTag(row, 'confirm')}>
                            <Check className="size-3" />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => void updateTag(row, 'remove')}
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

              {indexed && engine.modelReady && Boolean(draft.title.trim() || draft.body.trim()) && (
                <TagSuggestions noteId={noteId} title={draft.title} isCurrent={isCurrent}
                  restoredEmbedding={saveState === 'idle' ? initial.embedding : undefined} onAuto={onAuto} />
              )}

              <WikilinkEditor ref={bodyRef} body={draft.body} targets={targets}
                onEdit={body => session.edit({ body })} />

              <p className="mt-3 text-xs text-muted-foreground">
                Changes save automatically. Type <Kbd>[[</Kbd> to link a note.
                Press <Kbd>Ctrl/⌘ K</Kbd> to search.
              </p>
            </div>
        </div>
      </div>

      <aside id="related-panel" hidden={!showRelated} aria-label="Related notes" className="shrink-0 border-t bg-(--rail) p-4 @min-[56rem]:w-60 @min-[56rem]:overflow-y-auto @min-[56rem]:border-t-0 @min-[56rem]:border-l">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Related notes
        </h2>
        {indexed && engine.modelReady && notes ? (
          <RelatedNotes noteId={noteId} notes={notes} targets={targets} body={draft.body}
            current={isCurrent} insert={title => bodyRef.current?.link(title)} />
        ) : !deleting && (
          <p role="status" className="mt-3 text-xs text-muted-foreground">
            {saveState === 'save-error' || saveState === 'index-error'
              ? 'Retry saving or indexing to update related notes.'
              : 'Related notes will appear after indexing.'}
          </p>
        )}
      </aside>
    </div>
  )
}
