import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Switch, ToggleGroup } from 'radix-ui'
import { Loader2, Network, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { useNote, useNotes, useNoteTags, useTags } from '@/db/hooks'
import { logEvent } from '@/db/repositories'
import { buildGraph, type Graph } from '@/engine/api'
import type { Note } from '@/types'
import { Button } from '@/components/ui/button'
import { NoteMap } from '../components/NoteMap'
import { errorMessage, loadSample, showError } from '../lib/actions'
import type { LoadProgress } from '../lib/actions'
import { useUiStore } from '../store'
import { useMapTheme } from '../lib/mapTheme'
import { useEngineStatus } from '../lib/useEngineStatus'
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  PageHeader,
  ProgressBar,
  Sheet,
} from '../components/primitives'

type View = Parameters<typeof buildGraph>[0]
const VIEWS: View[] = ['combined', 'semantic', 'tags', 'links']
const VIEW_HELP: Record<View, string> = {
  combined: 'Meaning, shared tags and wikilinks together',
  semantic: 'Notes with similar meaning',
  tags: 'Notes that share tags',
  links: 'Notes joined by a wikilink',
}
/** Edits arrive in bursts while notes are indexed; wait for a pause before redrawing. */
const REBUILD_DELAY_MS = 600

function NotePreview({ noteId, onClose }: { noteId: string | null; onClose: () => void }) {
  const navigate = useNavigate()
  const note = useNote(noteId ?? undefined)
  const tags = useNoteTags(noteId ?? undefined)
  return (
    <Sheet
      open={noteId !== null}
      onOpenChange={(open) => { if (!open) onClose() }}
      title={note?.title || 'Untitled'}
      description="Note preview"
    >
      <div className="flex flex-wrap gap-1">
        {tags?.map((row) => (row.tag ? <Badge key={row.tagId}>#{row.tag.name}</Badge> : null))}
      </div>
      <p className="writing whitespace-pre-wrap wrap-anywhere">{note?.body}</p>
      <Button className="self-start" onClick={() => navigate(`/n/${noteId}`)}>Open in editor</Button>
    </Sheet>
  )
}

function MapCanvas({ notes }: { notes: Note[] }) {
  const tags = useTags()
  const theme = useMapTheme()
  // On a reload no note changes, so the map must redraw once the index is restored.
  const { modelReady } = useEngineStatus()
  const [view, setView] = useState<View>('combined')
  const labels = useUiStore(state => state.appearance.labels)
  const setAppearance = useUiStore(state => state.setAppearance)
  const [relayout, setRelayout] = useState(0)
  const [openNote, setOpenNote] = useState<string | null>(null)
  const [graph, setGraph] = useState<Graph | null>(null)
  const drawnView = useRef<View | null>(null)

  useEffect(() => { void logEvent('map_open') }, [])

  useEffect(() => {
    let cancelled = false
    const delay = drawnView.current === view ? REBUILD_DELAY_MS : 0
    const timer = window.setTimeout(() => {
      buildGraph(view).then((next) => {
        if (cancelled) return
        drawnView.current = view
        setGraph(next)
      }).catch((error: unknown) => {
        if (!cancelled) showError(errorMessage(error, 'Could not build the map'))
      })
    }, delay)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [view, notes, tags, modelReady])

  const tagNames = useMemo(() => new Map(tags?.map((tag) => [tag.id, tag.name])), [tags])
  // The eight largest clusters get a colour; everything else is grey.
  const coloured = useMemo(() => (graph?.clusters ?? [])
    .filter((cluster) => cluster.noteIds.length >= 2)
    .sort((a, b) => b.noteIds.length - a.noteIds.length || a.id - b.id)
    .slice(0, theme.clusters.length)
    .map((cluster, i) => ({ ...cluster, color: theme.clusters[i] })), [graph, theme])
  const colorOf = useMemo(() => new Map(coloured.map((cluster) => [cluster.id, cluster.color])), [coloured])
  const others = (graph?.nodes.length ?? 0) - coloured.reduce((sum, cluster) => sum + cluster.noteIds.length, 0)

  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b px-3 py-2">
        <ToggleGroup.Root
          type="single"
          value={view}
          onValueChange={(value) => { if (value) setView(value as View) }}
          aria-label="Map view"
          className="mode-tabs"
        >
          {VIEWS.map((value) => (
            <ToggleGroup.Item
              key={value}
              value={value}
              title={VIEW_HELP[value]}
              className="capitalize"
            >
              {value}
            </ToggleGroup.Item>
          ))}
        </ToggleGroup.Root>
        <label className="flex items-center gap-2 text-xs">
          <Switch.Root
            checked={labels}
            onCheckedChange={labels => setAppearance({ labels })}
            className="setting-switch"
          >
            <Switch.Thumb />
          </Switch.Root>
          Cluster labels
        </label>
        <Button variant="ghost" size="sm" onClick={() => setRelayout((count) => count + 1)}>
          <RefreshCw className="size-3.5" />
          New layout
        </Button>
        <span className="ml-auto text-xs tabular-nums text-muted-foreground">
          {graph ? `${graph.nodes.length} notes, ${graph.edges.length} edges` : 'Building the map…'}
        </span>
      </div>
      <div className="flex min-h-0 flex-1 flex-col @min-[46rem]:flex-row">
        <div className="relative min-h-[48svh] min-w-0 flex-1 @min-[46rem]:min-h-0">
          {graph && graph.nodes.length > 0 ? (
            <NoteMap
              selected={openNote} graph={graph} colorOf={colorOf} tagNames={tagNames} labels={labels}
              theme={theme} relayout={relayout} onOpen={setOpenNote}
            />
          ) : (
            <p className="p-8 text-center text-sm text-muted-foreground">Notes appear here once they are indexed.</p>
          )}
        </div>
        <aside className="shrink-0 border-t p-5 text-[.8125rem] @min-[46rem]:w-56 @min-[46rem]:overflow-y-auto @min-[46rem]:border-t-0 @min-[46rem]:border-l" aria-label="Legend">
          <h2 className="mb-2 font-semibold">Clusters</h2>
          <ul className="space-y-1.5">
            {coloured.map((cluster, index) => (
              <li key={cluster.id} className="flex items-center gap-2">
                <span className="font-mono text-xs text-muted-foreground">{index + 1}</span>
                <span className="size-2.5 shrink-0 rounded-full border border-foreground" style={{ background: cluster.color }} />
                <span className="min-w-0 flex-1 truncate" title={cluster.label}>{cluster.label}</span>
                <span className="tabular-nums text-muted-foreground">{cluster.noteIds.length}</span>
              </li>
            ))}
            {others > 0 ? (
              <li className="flex items-center gap-2">
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: theme.other }} />
                <span className="flex-1">Other</span>
                <span className="tabular-nums text-muted-foreground">{others}</span>
              </li>
            ) : null}
          </ul>
          {others > 0 && <p className="mt-2 text-xs text-muted-foreground">Other covers any remaining groups and notes without a cluster.</p>}
          <h2 className="mb-2 mt-5 font-semibold">Edges</h2>
          <ul className="space-y-1.5">
            <li className="flex items-center gap-2"><span className="w-5 border-t-2 border-foreground/70" />Wikilink</li>
            <li className="flex items-center gap-2"><span className="w-5 border-t border-dotted border-foreground/70" />Similarity or tags</li>
          </ul>
          <p className="mt-3 text-muted-foreground">Hover an edge to see why two notes are related. Click a note to read it.</p>
        </aside>
      </div>
      <NotePreview noteId={openNote} onClose={() => setOpenNote(null)} />
    </>
  )
}

export function MapRoute() {
  const notes = useNotes()
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<LoadProgress | null>(null)
  const count = notes?.length ?? 0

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
    <div className="@container flex h-full flex-col overflow-y-auto">
      <PageHeader title="Map" subtitle="A view of how your notes connect." />
      {notes && count >= 5 ? <MapCanvas notes={notes} /> : (
        <div className="flex min-h-0 flex-1 items-center justify-center p-8">
          {notes === undefined ? (
            <p className="text-sm text-muted-foreground">Loading notes…</p>
          ) : (
            <Card className="w-full max-w-md">
              <CardHeader>
                <span className="mb-1 flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Network className="size-4" />
                </span>
                <CardTitle className="text-base">Not enough notes</CardTitle>
                <CardDescription>The map needs at least 5 notes.</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap items-center gap-2">
                  <Button onClick={() => void load()} disabled={busy}>
                    {busy ? <Loader2 className="animate-spin motion-reduce:animate-none" /> : null}
                    Load sample workspace
                  </Button>
                  <span className="text-xs text-muted-foreground">{count} / 5 notes</span>
                </div>
                {progress && progress.total > 0 ? (
                  <div className="mt-4">
                    <ProgressBar value={(progress.done / progress.total) * 100} />
                    <p className="mt-1.5 text-xs text-muted-foreground">
                      Indexing {progress.done} of {progress.total} notes…
                    </p>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  )
}
