import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Switch, ToggleGroup } from 'radix-ui'
import { Loader2, Network, RefreshCw, X, Search } from 'lucide-react'
import { toast } from 'sonner'
import { useNotes, useTags } from '@/db/hooks'
import { logEvent } from '@/db/repositories'
import { buildGraph, type Graph } from '@/engine/api'
import type { Note } from '@/types'
import { Button } from '@/components/ui/button'
import { NoteMap } from '../components/NoteMap'
import { errorMessage, loadSample, showError } from '../lib/actions'
import type { LoadProgress } from '../lib/actions'
import { useUiStore } from '../store'
import { connections, remainingGroups } from '../lib/mapDisplay'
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

function MapFinder({ graph, select }: { graph: Graph; select: (id: string) => void }) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [index, setIndex] = useState(0)
  const matches = graph.nodes.filter(n => (n.title || 'Untitled').toLowerCase().includes(query.trim().toLowerCase()))
  const active = Math.max(0, Math.min(index, matches.length - 1))
  function choose(id: string) {
    setOpen(false)
    setQuery('')
    setIndex(0)
    select(id)
  }
  return (
    <div className="relative w-full max-w-64" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false) }}>
      <Search className="pointer-events-none absolute top-2.5 left-2 size-4 text-muted-foreground" />
      <input type="search" role="combobox" aria-label="Find a map note" aria-expanded={open}
        aria-controls={open ? 'map-results' : undefined} aria-activedescendant={open && matches.length ? 'map-note-' + active : undefined}
        className="min-h-9 w-full rounded-md border border-input bg-card pr-2 pl-8 text-sm" placeholder="Find a map note…"
        value={query} onClick={() => setOpen(true)}
        onChange={e => { setQuery(e.target.value); setIndex(0); setOpen(true) }}
        onKeyDown={e => {
          if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); setOpen(false) }
          if (e.key === 'Enter' && open && matches[active]) { e.preventDefault(); choose(matches[active].id) }
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            const next = Math.max(0, Math.min(matches.length - 1, active + (e.key === 'ArrowDown' ? 1 : -1)))
            setIndex(next)
            setOpen(true)
            requestAnimationFrame(() => document.getElementById('map-note-' + next)?.scrollIntoView({ block: 'nearest' }))
          }
        }} />
      {open && <div className="absolute top-full z-20 mt-1 max-h-[35svh] w-full overflow-auto rounded-md border bg-popover p-1 shadow-md">
        <div role="listbox" id="map-results" aria-label="Map notes">
          {matches.map((n,i) => <button key={n.id} type="button" role="option" tabIndex={-1} id={'map-note-' + i}
            onMouseDown={e => e.preventDefault()} aria-selected={i === active} onClick={() => choose(n.id)}
            className="block w-full rounded px-2 py-2 text-left text-sm wrap-anywhere hover:bg-muted aria-selected:bg-accent">{n.title || 'Untitled'}</button>)}
        </div>
        {!matches.length && <p role="status" className="p-2 text-sm">No matching notes</p>}
      </div>}
    </div>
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
  const [highlighted, setHighlighted] = useState<number | null>(null)
  const [paused, setPaused] = useState(false)
  const navigate = useNavigate()
  const origin = useRef<HTMLElement | null>(null)
  const close = useRef<HTMLButtonElement>(null)
  function select(id: string) {
    if (!openNote) origin.current = document.activeElement as HTMLElement
    setHighlighted(null)
    setPaused(true)
    setOpenNote(id)
  }
  useEffect(() => {
    if (!openNote) return
    close.current?.focus({ preventScroll: true })
    close.current?.closest('aside')?.scrollIntoView({ block: 'nearest' })
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape' && !e.defaultPrevented) setOpenNote(null)
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [openNote])
  useEffect(() => {
    if (!openNote && origin.current) {
      const target = origin.current === document.body
        ? document.querySelector<HTMLInputElement>('.map-page [role="combobox"]') : origin.current
      target?.focus()
      origin.current = null
    }
  }, [openNote])
  const drawnView = useRef<View | null>(null)

  useEffect(() => { void logEvent('map_open') }, [])

  useEffect(() => {
    let cancelled = false
    const delay = drawnView.current === view ? REBUILD_DELAY_MS : 0
    const timer = window.setTimeout(() => {
      buildGraph(view).then((next) => {
        if (cancelled) return
        drawnView.current = view
        setHighlighted(null)
        setGraph(next)
        setOpenNote(id => next.nodes.some(n => n.id === id) ? id : null)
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
  const other = graph && remainingGroups(graph, colorOf)
  const adjacent = useMemo(() => graph ? connections(graph, openNote) : new Set<string>(), [graph, openNote])
  const note = notes.find(n => n.id === openNote)
  const node = graph?.nodes.find(n => n.id === openNote)

  return (
    <>
      <div className="map-toolbar flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b px-3 py-2">
        {graph && <MapFinder graph={graph} select={select} />}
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
        <Button variant="ghost" size="sm" title="Rearrange the map and fit all notes" onClick={() => { setHighlighted(null); setOpenNote(null); setPaused(false); setRelayout(count => count + 1) }}>
          <RefreshCw className="size-3.5" />
          New layout
        </Button>
        <span className="ml-auto text-xs tabular-nums text-muted-foreground">
          {graph ? `${graph.nodes.length} notes, ${graph.edges.length} edges` : 'Building the map…'}
        </span>
      </div>
      <div className="flex min-h-0 flex-1 flex-col @min-[46rem]:flex-row">
        <div className="map-stage relative min-h-[48svh] min-w-0 flex-1 @min-[46rem]:min-h-0">
          {graph && graph.nodes.length > 0 ? (
            <NoteMap
              selected={openNote} highlighted={highlighted} graph={graph} colorOf={colorOf} tagNames={tagNames} labels={labels}
              theme={theme} relayout={relayout} onOpen={select} adjacent={adjacent} paused={paused} onPause={setPaused}
            />
          ) : (
            <p className="p-8 text-center text-sm text-muted-foreground">{graph ? 'Notes appear here once they are indexed.' : 'Building your map…'}</p>
          )}
        </div>
        {note && node ? (
          <aside aria-label="Note inspector" className="map-inspector flex flex-col border-t bg-card @min-[46rem]:w-64 @min-[46rem]:border-t-0 @min-[46rem]:border-l">
            <div className="flex items-center justify-between border-b px-4 py-2">
              <span className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">Selected note</span>
              <Button ref={close} size="icon-sm" variant="ghost" aria-label="Close selection" onClick={() => setOpenNote(null)}><X /></Button>
            </div>
            <div key={note.id} className="min-h-0 flex-1 overflow-y-auto p-4">
              <h2 aria-live="polite" className="editorial text-xl leading-tight font-semibold wrap-anywhere">{note.title || 'Untitled'}</h2>
              <div className="my-3 flex flex-wrap gap-1">{node.tagIds.map(id => tagNames.has(id) && <Badge key={id}>#{tagNames.get(id)}</Badge>)}</div>
              <details open className="mb-4 border-y py-2 text-sm">
                <summary className="cursor-pointer font-medium">{adjacent.size} connections</summary>
                {graph?.nodes.filter(n => adjacent.has(n.id)).map(n => <button key={n.id} onClick={() => select(n.id)}
                  className="block w-full py-1.5 text-left text-primary wrap-anywhere hover:underline">{n.title || 'Untitled'}</button>)}
              </details>
              <p className="text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere">{note.body || 'No text yet'}</p>
            </div>
            <div className="border-t p-3"><Button className="w-full" onClick={() => navigate('/n/' + note.id)}>Open note</Button></div>
          </aside>
        ) : <aside className="shrink-0 border-t bg-(--rail) p-5 text-[.8125rem] @min-[46rem]:w-64 @min-[46rem]:overflow-y-auto @min-[46rem]:border-t-0 @min-[46rem]:border-l" aria-label="Legend">
          <h2 className="mb-2 font-semibold">Clusters</h2>
          <ul className="space-y-1.5">
            {coloured.map((cluster, index) => (
              <li key={cluster.id}>
                <button type="button" className="group-key" aria-pressed={highlighted === cluster.id}
                  title={'Highlight ' + cluster.label} onClick={() => setHighlighted(id => id === cluster.id ? null : cluster.id)}>
                <span className="font-mono text-xs text-muted-foreground">{index + 1}</span>
                <span className="size-3 shrink-0 rounded-full" style={{ background: cluster.color }} />
                <span className="min-w-0 flex-1 truncate" title={cluster.label}>{cluster.label}</span>
                <span className="tabular-nums text-muted-foreground">{cluster.noteIds.length}</span>
                </button>
              </li>
            ))}
          </ul>
          {other && <div className="mt-4 space-y-2 border-t pt-3 text-muted-foreground">
            <p><span className="group-dot" style={{background: theme.small}} />{other.groups} additional groups · {other.members} notes</p>
            <p><span className="group-dot" style={{background: theme.other}} />{other.individual} individual notes</p>
          </div>}
          <h2 className="mb-2 mt-5 font-semibold">Edges</h2>
          <ul className="space-y-1.5">
            <li className="flex items-center gap-2"><span className="w-5 border-t-2 border-foreground/70" />Wikilink</li>
            <li className="flex items-center gap-2"><span className="w-5 border-t border-dotted border-foreground/70" />Similarity or tags</li>
          </ul>
          <p className="mt-3 text-muted-foreground">Hover an edge to see why two notes are related. Click a note to read it.</p>
        </aside>}
      </div>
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
    <div className="map-page @container flex h-full flex-col overflow-y-auto">
      <PageHeader title="Knowledge Map" subtitle="Select a group to highlight it, or a note to explore its connections." />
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
