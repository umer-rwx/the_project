import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Dialog, ToggleGroup } from 'radix-ui'
import { CircleHelp, Loader2, Search, X } from 'lucide-react'
import { logEvent } from '@/db/repositories'
import { useNotes, useTags } from '@/db/hooks'
import type { TagWithCount } from '@/db/hooks'
import {
  search as apiSearch,
  type SearchResult,
  type SearchHit,
  type SearchMode,
} from '@/engine/api'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { errorMessage, showError } from '../lib/actions'
import { statusPercent, useEngineStatus } from '../lib/useEngineStatus'
import { useUiStore } from '../store'
import { Kbd, ProgressBar } from './primitives'

import { effectiveMode, filterHits, scheduleSearch, splitQuery, toggleFilter } from '../lib/palette'
import { SearchSnippet } from './SearchSnippet'

function startSearch(mode: SearchMode) {
  const ts = Date.now()
  void logEvent('search_start', { mode, ts }).catch(() => console.warn('Could not log search'))
  return ts
}

function recordOpen(noteId: string, rank: number, started: number | null, mode: SearchMode, queryLength: number) {
  void logEvent('search_open', {
    noteId, rank, mode, queryLength, ms: started ? Date.now() - started : 0,
  }).catch(() => console.warn('Could not log opened result'))
}

const MODES: SearchMode[] = ['keyword', 'semantic', 'hybrid']

function ScoreBars({ parts }: { parts: SearchHit['parts'] }) {
  const entries = [
    { label: 'sem', value: parts.sem },
    { label: 'kw', value: parts.kw },
    { label: 'tag', value: parts.tag },
  ].filter((entry): entry is { label: string; value: number } => typeof entry.value === 'number')

  if (!entries.length) {
    return <span className="text-[10px] text-muted-foreground">no scores</span>
  }

  return (
    <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
      {entries.map((entry) => (
        <span key={entry.label} className="flex items-center gap-1 text-[10px] text-muted-foreground">
          <span className="w-5 tabular-nums">{entry.label}</span>
          <span className="h-1 w-14 overflow-hidden rounded-full bg-muted">
            <span
              className="block h-full rounded-full bg-primary"
              style={{ width: `${Math.min(100, Math.max(0, entry.value * 100))}%` }}
            />
          </span>
          <span className="w-7 tabular-nums">{entry.value.toFixed(2)}</span>
        </span>
      ))}
    </div>
  )
}

export function SearchPalette() {
  const navigate = useNavigate()
  const notes = useNotes()
  const tags = useTags()
  const engine = useEngineStatus()

  const open = useUiStore((state) => state.paletteOpen)
  const setOpen = useUiStore((state) => state.setPaletteOpen)
  const query = useUiStore((state) => state.paletteQuery)
  const setQuery = useUiStore((state) => state.setPaletteQuery)
  const mode = useUiStore((state) => state.mode)
  const setMode = useUiStore((state) => state.setMode)
  const debug = useUiStore((state) => state.debug)
  const setDebug = useUiStore((state) => state.setDebug)

  const [response, setResponse] = useState<{
    query: string; mode: SearchMode; result?: SearchResult; preview: boolean; failed?: boolean
  }>()
  const [active, setActive] = useState(0)
  const { filters, text } = splitQuery(query)
  const target = effectiveMode(mode, engine.modelReady, text)
  const current = response?.query === query && (response.mode === target ||
    (response.mode === 'keyword' && target !== 'keyword' && response.result)) ? response : undefined
  const hits = filterHits(current?.result?.hits ?? [], filters, tags ?? [])
  const tagHits = current?.result?.tagHits ?? []
  const provisional = current && (current.preview || current.mode !== target)
  const searching = Boolean(query.trim() && (!current || provisional))
  const ms = Math.round(current?.result?.ms ?? 0)

  const seqRef = useRef(0)
  const startRef = useRef<number | null>(null)
  const restore = useRef<HTMLElement | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const noteById = useMemo(() => new Map((notes ?? []).map((note) => [note.id, note])), [notes])
  const tagById = useMemo(() => new Map((tags ?? []).map((tag) => [tag.id, tag])), [tags])

  useEffect(() => {
    if (!open) return
    const timer = window.setTimeout(() => inputRef.current?.focus(), 0)
    return () => window.clearTimeout(timer)
  }, [open])

  useEffect(() => {
    if (!open || !query.trim()) return
    const seq = ++seqRef.current
    if (startRef.current === null) {
      startRef.current = startSearch(mode)
    }
    return scheduleSearch(apiSearch, query.trim(), target, seq, (result, preview) => {
      if (seq !== seqRef.current) return
      setResponse({ query, mode: target, result, preview })
      setActive(0)
    }, error => {
      if (seq !== seqRef.current) return
      setResponse({ query, mode: target, failed: true, preview: false })
      showError(errorMessage(error, 'Search failed'))
    })
  }, [open, query, mode, target, tags])

  useEffect(() => {
    if (open) document.getElementById(`search-hit-${active}`)?.scrollIntoView({ block: 'nearest' })
  }, [active, open])

  function clearResults() {
    seqRef.current++
    setResponse(undefined)
    setActive(0)
  }

  function closePalette() {
    clearResults()
    startRef.current = null
    setOpen(false)
  }

  function handleOpenChange(next: boolean) {
    if (next) setOpen(true)
    else closePalette()
  }

  function handleQueryChange(next: string) {
    if (next === query) return
    clearResults()
    setQuery(next)
    if (!next.trim()) startRef.current = null
  }

  function applyTagFilter(name: string) {
    handleQueryChange(toggleFilter(query, name))
    inputRef.current?.focus()
  }

  function tagKey(event: ReactKeyboardEvent<HTMLButtonElement>, name: string) {
    if (event.key === 'Tab' && !event.shiftKey && !filters.includes(name)) {
      event.preventDefault()
      applyTagFilter(name)
    }
  }

  function openResult(index: number) {
    const hit = hits[index]
    if (!hit) return
    restore.current = null
    recordOpen(hit.noteId, index + 1, startRef.current, mode, query.length)
    closePalette()
    navigate(`/n/${hit.noteId}`)
  }

  function handleKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActive((index) => Math.min(index + 1, Math.max(0, hits.length - 1)))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((index) => Math.max(index - 1, 0))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      void openResult(active)
    }
  }

  const percent = statusPercent(engine.progress)

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Dialog.Content
          onOpenAutoFocus={() => {
            restore.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
          }}
          onCloseAutoFocus={event => {
            event.preventDefault()
            const previous = restore.current
            const target = previous?.isConnected && previous.offsetWidth ? previous
              : document.querySelector<HTMLElement>('main [aria-label="Note title"]') ?? document.querySelector('main')
            target?.focus()
          }}
          className="fixed left-1/2 top-[6vh] max-h-[88dvh] z-50 flex w-[min(640px,94vw)] -translate-x-1/2 flex-col overflow-y-auto rounded-xl border bg-popover shadow-2xl outline-none">
          <Dialog.Title className="sr-only">Search notes</Dialog.Title>
          <Dialog.Description className="sr-only">
            Search your notes by keyword or meaning.
          </Dialog.Description>

          <div className="flex shrink-0 items-center gap-2 border-b px-3 py-2.5">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <input
              ref={inputRef}
              value={query}
              onChange={(event) => handleQueryChange(event.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Search notes…"
              role="combobox"
              aria-expanded="true"
              aria-controls="search-hits"
              aria-activedescendant={hits[active] ? `search-hit-${active}` : undefined}
              aria-label="Search query"
              className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
            {searching ? (
              <Loader2 className="size-3.5 shrink-0 animate-spin text-muted-foreground motion-reduce:animate-none" />
            ) : null}
            <button
              type="button"
              onClick={() => setDebug(!debug)}
              aria-label="Toggle debug scores"
              aria-pressed={debug}
              title="Debug scores"
              className={cn(
                'flex size-6 shrink-0 items-center justify-center rounded border text-xs text-muted-foreground',
                debug && 'border-primary bg-primary/10 font-semibold text-primary',
              )}
            >
              ?
            </button>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon-xs" aria-label="Close search">
                <X />
              </Button>
            </Dialog.Close>
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-2">
            <ToggleGroup.Root aria-label="Search mode"
              type="single"
              value={mode}
              onValueChange={(value) => {
                if (value && value !== mode) {
                  clearResults()
                  setMode(value as SearchMode)
                }
              }}
              className="flex gap-1 rounded-md bg-muted p-0.5"
            >
              {MODES.map((value) => (
                <ToggleGroup.Item
                  key={value}
                  value={value}
                  className="rounded px-2.5 py-1 text-[11px] capitalize text-muted-foreground outline-none hover:bg-background/60 data-[state=on]:bg-background data-[state=on]:font-medium data-[state=on]:text-foreground data-[state=on]:shadow-sm"
                >
                  {value}
                </ToggleGroup.Item>
              ))}
            </ToggleGroup.Root>
            {provisional ? (
              <span className="text-[10px] text-muted-foreground">keyword preview…</span>
            ) : null}
          </div>

          {!engine.modelReady ? (
            <div className="shrink-0 border-b bg-muted/40 px-3 py-2">
              <div className="flex items-center justify-between text-[11px] font-medium">
                <span>{engine.queued ? 'Keyword only — preparing semantic search' : 'Keyword only — retry MiniLM in the sidebar'}</span>
                {engine.queued > 0 && <span className="tabular-nums text-muted-foreground">{Math.round(percent)}%</span>}
              </div>
              {engine.queued > 0 && <ProgressBar className="mt-1.5" value={percent} />}
            </div>
          ) : null}

          {filters.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 border-b px-3 py-2">
              {filters.map(name => (
                <button key={name} type="button" aria-label={`Remove filter #${name}`}
                  onClick={() => applyTagFilter(name)}
                  className="flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] text-primary hover:bg-primary/20">
                  #{name}<X className="size-3" />
                </button>
              ))}
            </div>
          )}

          {tagHits.length > 0 ? (
            <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b px-3 py-2">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                Tags
              </span>
              {tagHits.slice(0, 3).map((hit) => {
                const tag = tagById.get(hit.tagId)
                if (!tag) return null
                return (
                  <button
                    key={hit.tagId}
                    aria-pressed={filters.includes(tag.name)}
                    onKeyDown={event => tagKey(event, tag.name)}
                    type="button"
                    onClick={() => applyTagFilter(tag.name)}
                    className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/20"
                  >
                    #{tag.name}
                    <span className="ml-1 opacity-60">{hit.noteCount}</span>
                  </button>
                )
              })}
            </div>
          ) : null}

          <div id="search-hits" role="listbox" aria-label="Search results" aria-busy={searching} className="max-h-[46vh] min-h-28 overflow-y-auto p-1.5">
            {!query.trim() ? (
              <div className="flex h-24 flex-col items-center justify-center gap-1 text-center text-xs text-muted-foreground">
                <CircleHelp className="size-5" />
                <p>Search by a word, a phrase, or a half-remembered idea.</p>
                <p className="text-[10px]">Prefix with #tag to filter by tag.</p>
              </div>
            ) : current?.failed ? (
              <p role="alert" className="p-4 text-center text-xs">Search failed. Edit the query to try again.</p>
            ) : hits.length === 0 && !searching ? (
              <p className="px-3 py-8 text-center text-xs text-muted-foreground">
                No results for “{query.trim()}”.
              </p>
            ) : (
              hits.map((hit, index) => {
                const note = noteById.get(hit.noteId)
                const matchedTags = hit.matchedTagIds
                  .map((id) => tagById.get(id))
                  .filter((tag): tag is TagWithCount => Boolean(tag))

                return (
                  <div
                    key={hit.noteId}
                    id={`search-hit-${index}`}
                    role="option"
                    aria-selected={index === active}
                    onMouseEnter={() => setActive(index)}
                    onClick={() => void openResult(index)}
                    className={cn(
                      'cursor-pointer rounded-md px-2.5 py-2',
                      index === active && 'bg-accent text-accent-foreground',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium">
                        {note?.title || 'Untitled'}
                      </span>
                      <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">
                        {hit.score.toFixed(2)}
                      </span>
                    </div>
                    <p
                      className="mt-0.5 line-clamp-2 text-xs text-muted-foreground [&_mark]:rounded [&_mark]:bg-primary/20 [&_mark]:text-foreground"
                    >
                      <SearchSnippet text={hit.snippet} keyword={hit.parts.kw !== undefined} />
                    </p>
                    {matchedTags.length > 0 ? (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {matchedTags.slice(0, 4).map((tag) => (
                          <button
                            key={tag.id}
                            aria-pressed={filters.includes(tag.name)}
                            onKeyDown={event => tagKey(event, tag.name)}
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation()
                              applyTagFilter(tag.name)
                            }}
                            className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground hover:bg-primary/10 hover:text-primary"
                          >
                            #{tag.name}
                          </button>
                        ))}
                      </div>
                    ) : null}
                    {debug ? <ScoreBars parts={hit.parts} /> : null}
                  </div>
                )
              })
            )}
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t px-3 py-2 text-[11px] text-muted-foreground">
            <span role="status" className="tabular-nums">
              {hits.length} results, {ms} ms, {provisional ? 'keyword' : target}
            </span>
            <span className="flex flex-wrap items-center gap-1.5">
              <Kbd>↑↓</Kbd> navigate
              <Kbd>↵</Kbd> open
              <Kbd>Tab</Kbd> filter
              <Kbd>esc</Kbd> close
            </span>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
