import { type ReactNode, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { TagTree } from './TagTree'
import { splitQuery } from '../lib/palette'
import type { TagTreeData } from '../lib/tagTree'
import {
  ChevronDown,
  FileText,
  Inbox as InboxIcon,
  Loader2,
  Map as MapIcon,
  Search,
  Notebook,
} from 'lucide-react'
import { rebuildAll } from '@/engine/api'
import { showError } from '../lib/actions'
import { cn } from '@/lib/utils'
import { Badge, Kbd, ProgressBar } from './primitives'
import { SettingsSheet } from './SettingsSheet'
import { statusPercent, useEngineStatus } from '../lib/useEngineStatus'
import { useUiStore } from '../store'

const IS_MAC = /Mac|iPod|iPhone|iPad/.test(navigator.userAgent)

type NavItemProps = {
  to: string
  icon: ReactNode
  label: string
  badge?: number
  end?: boolean
}

function NavItem({ to, icon, label, badge, end }: NavItemProps) {
  const { pathname } = useLocation()
  const inEditor = to === '/' && pathname.startsWith('/n/')
  if (inEditor) return (
    <Link to="/" aria-current="location" className="flex items-center gap-2 rounded-md bg-accent px-3 py-2 text-sm font-medium text-foreground">
      {icon}{label}
    </Link>
  )
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        cn(
          'flex items-center gap-2 rounded-md px-3 py-2 text-sm text-muted-foreground',
          'transition-colors hover:bg-accent hover:text-foreground motion-reduce:transition-none',
          isActive && 'bg-accent font-medium text-foreground',
        )
      }
    >
      <span className="flex size-4 shrink-0 items-center justify-center">{icon}</span>
      <span className="flex-1 truncate">{label}</span>
      {badge !== undefined ? (
        <Badge variant="muted" className="min-w-5 justify-center px-1.5 tabular-nums">
          {badge}
        </Badge>
      ) : null}
    </NavLink>
  )
}

function ModelStatus() {
  const engine = useEngineStatus()
  if (engine.modelReady) return null
  if (engine.queued === 0) {
    return (
      <div role="alert" className="border-b bg-muted/40 px-3 py-2 text-xs">
        <p>Semantic indexing unavailable. Keyword search still works.</p>
        <button className="mt-1 underline" type="button"
          onClick={() => void rebuildAll().catch(() => showError('Could not start semantic indexing. Check local model files.'))}>
          Retry MiniLM
        </button>
      </div>
    )
  }

  const percent = statusPercent(engine.progress)
  return (
    <div role="status" className="shrink-0 border-b bg-muted/40 px-3 py-2">
      <div className="flex items-center justify-between text-xs font-medium">
        <span className="flex items-center gap-1.5">
          <Loader2 className="size-3 animate-spin motion-reduce:animate-none" />
          {Math.round(percent) >= 100 || !percent ? 'Preparing semantic search…' : 'Loading MiniLM'}
        </span>
        {percent > 0 && Math.round(percent) < 100 && <span className="tabular-nums text-muted-foreground">{Math.round(percent)}%</span>}
      </div>
      {percent > 0 && Math.round(percent) < 100 && <ProgressBar className="mt-1.5" value={percent} />}
      <p className="mt-1.5 text-xs leading-tight text-muted-foreground">
        You can keep writing and use keyword search.
      </p>
    </div>
  )
}

export function Sidebar({ pendingCount, tree }: { pendingCount: number; tree?: TagTreeData }) {
  const query = useUiStore(state => state.paletteQuery)
  const openPalette = useUiStore((state) => state.openPalette)
  const { key } = useLocation()
  const [tagsOpen, setTagsOpen] = useState(true)
  const [tagQuery, setTagQuery] = useState('')
  const [expandedAt, setExpandedAt] = useState<string>()
  const expanded = expandedAt === key

  return (
    <aside aria-label="Workspace" className="flex max-h-[70svh] shrink-0 flex-col border-b bg-sidebar text-sidebar-foreground @min-[48rem]:h-full @min-[48rem]:max-h-none @min-[48rem]:w-(--sidebar-width) @min-[48rem]:border-r @min-[48rem]:border-b-0"
      onKeyDown={event => {
        if (event.key === 'Escape' && expanded && event.currentTarget.contains(event.target as Node)) {
          setExpandedAt(undefined)
          document.getElementById('workspace-toggle')?.focus()
        }
      }}>
      <button type="button" id="workspace-toggle" aria-controls="workspace-menu" aria-expanded={expanded}
        className="flex shrink-0 justify-between px-4 py-3 text-sm font-medium @min-[48rem]:hidden"
        onClick={() => setExpandedAt(expanded ? undefined : key)}>
        Semantic Notes <span>{expanded ? 'Close menu' : 'Menu'}</span>
      </button>
      <div id="workspace-menu" className={cn('min-h-0 flex-auto flex-col overflow-y-auto @min-[48rem]:flex', expanded ? 'flex' : 'hidden')}>
        <ModelStatus />

        <div className="shrink-0 px-3 pb-4 pt-5">
          <div className="workspace-brand hidden items-center gap-2 px-1 @min-[48rem]:flex">
            <span className="flex size-5 items-center justify-center text-primary">
              <Notebook className="size-5" />
            </span>
            <span className="text-base font-semibold tracking-tight">Semantic Notes</span>
          </div>
          <button
            type="button"
            onClick={() => openPalette()}
            className="mt-5 flex w-full items-center gap-2 rounded-md border-border border bg-muted px-2 py-2 text-sm text-foreground hover:bg-accent hover:text-foreground"
          >
            <Search className="size-3.5" />
            <span className="flex-1 text-left">Search notes</span>
            <Kbd>{IS_MAC ? '⌘K' : 'Ctrl K'}</Kbd>
          </button>
        </div>

        <nav aria-label="Main" onClick={event => {
            if ((event.target as Element).closest('a')) setExpandedAt(undefined)
          }} className="shrink-0 px-2 pb-3 @min-[48rem]:min-h-0 @min-[48rem]:flex-1 @min-[48rem]:overflow-y-auto">
          <div className="nav-heading">Workspace</div>
          <div className="workspace-links space-y-1">
            <NavItem to="/" icon={<FileText className="size-4" />} label="All notes" end />
            <NavItem to="/inbox" icon={<InboxIcon className="size-4" />} label="Inbox" badge={pendingCount} />
            <NavItem to="/map" icon={<MapIcon className="size-4" />} label="Map" />
          </div>

          <div className="mx-2 mt-5 border-t pt-2">
            <button type="button" className="nav-heading mx-0 flex w-full items-center justify-between rounded py-2 hover:bg-accent"
              aria-expanded={tagsOpen} aria-controls="sidebar-tags" onClick={() => setTagsOpen(value => !value)}>
              Tags <ChevronDown className={cn('size-4', !tagsOpen && '-rotate-90')} />
            </button>
          </div>
          <div id="sidebar-tags" hidden={!tagsOpen}>
            {!!tree?.roots.length && <div className="mx-3 mb-2">
              <input type="search" value={tagQuery} onChange={e => setTagQuery(e.target.value)}
                aria-label="Filter tags" placeholder="Filter tags…" className="min-h-8 w-full rounded border bg-transparent px-2 text-xs placeholder:text-muted-foreground" />
            </div>}
            <TagTree query={tagQuery} tree={tree} selected={splitQuery(query).filters} filter={name => openPalette('#' + name)} />
          </div>
        </nav>

        <div className="shrink-0 border-t p-2">
          <SettingsSheet />
        </div>
      </div>
    </aside>
  )
}
