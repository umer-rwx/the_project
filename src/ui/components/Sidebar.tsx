import { type ReactNode, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { Collapsible } from 'radix-ui'
import {
  ChevronRight,
  FileText,
  Inbox as InboxIcon,
  Loader2,
  Map as MapIcon,
  Search,
  Sparkles,
} from 'lucide-react'
import type { TagWithCount } from '@/db/hooks'
import { useTags } from '@/db/hooks'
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
    <Link to="/" aria-current="location" className="flex items-center gap-2 rounded-md bg-accent px-2 py-1.5 text-sm font-medium text-foreground">
      {icon}{label}
    </Link>
  )
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        cn(
          'flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-muted-foreground',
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
      <div className="flex items-center justify-between text-[11px] font-medium">
        <span className="flex items-center gap-1.5">
          <Loader2 className="size-3 animate-spin motion-reduce:animate-none" />
          {percent >= 100 ? 'Preparing search' : 'Loading MiniLM'}
        </span>
        <span className="tabular-nums text-muted-foreground">{Math.round(percent)}%</span>
      </div>
      <ProgressBar className="mt-1.5" value={percent} />
      <p className="mt-1.5 text-[10px] leading-tight text-muted-foreground">
        Keyword only — semantic search is unavailable until the model is ready.
      </p>
    </div>
  )
}

function TagTree() {
  const tags = useTags()
  const openPalette = useUiStore((state) => state.openPalette)
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})

  if (!tags?.length) {
    return <p className="px-2 py-1 text-xs text-muted-foreground">No tags yet.</p>
  }

  const byId = new Map(tags.map((tag) => [tag.id, tag]))
  const children = new Map<string | null, TagWithCount[]>()
  for (const tag of tags) {
    const parent = tag.parentId && byId.has(tag.parentId) ? tag.parentId : null
    const siblings = children.get(parent) ?? []
    siblings.push(tag)
    children.set(parent, siblings)
  }

  const renderNodes = (parentId: string | null, depth: number): ReactNode => {
    if (depth > 3) return null
    return (children.get(parentId) ?? []).map((tag) => {
      const kids = children.get(tag.id) ?? []
      const name = (
        <>
          <span className="min-w-0 flex-1 truncate">#{tag.name}</span>
          <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">
            {tag.noteCount}
          </span>
        </>
      )

      if (!kids.length || depth === 3) {
        return (
          <button
            key={tag.id}
            type="button"
            onClick={() => openPalette(`#${tag.name}`)}
            className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <span className="w-3 shrink-0" />
            {name}
          </button>
        )
      }

      return (
        <Collapsible.Root
          key={tag.id}
          open={!collapsed[tag.id]}
          onOpenChange={(open) => setCollapsed((prev) => ({ ...prev, [tag.id]: !open }))}
        >
          <Collapsible.Trigger className="group flex w-full items-center gap-1 rounded-md px-1 py-1 text-left text-xs text-muted-foreground hover:bg-accent hover:text-foreground [&[data-state=open]_.tree-chevron]:rotate-90">
            <ChevronRight className="tree-chevron size-3 shrink-0 transition-transform motion-reduce:transition-none" />
            {name}
          </Collapsible.Trigger>
          <Collapsible.Content className="pl-2">
            {renderNodes(tag.id, depth + 1)}
          </Collapsible.Content>
        </Collapsible.Root>
      )
    })
  }

  return <div className="space-y-0.5">{renderNodes(null, 1)}</div>
}

export function Sidebar({ pendingCount }: { pendingCount: number }) {
  const openPalette = useUiStore((state) => state.openPalette)
  const { key } = useLocation()
  const [expandedAt, setExpandedAt] = useState<string>()
  const expanded = expandedAt === key

  return (
    <aside aria-label="Workspace" className="flex max-h-[70svh] shrink-0 flex-col border-b bg-sidebar text-sidebar-foreground md:h-full md:max-h-none md:w-56 md:border-r md:border-b-0 xl:w-60"
      onKeyDown={event => {
        if (event.key === 'Escape' && expanded && event.currentTarget.contains(event.target as Node)) {
          setExpandedAt(undefined)
          document.getElementById('workspace-toggle')?.focus()
        }
      }}>
      <button type="button" id="workspace-toggle" aria-controls="workspace-menu" aria-expanded={expanded}
        className="flex shrink-0 justify-between px-4 py-3 text-sm font-medium md:hidden"
        onClick={() => setExpandedAt(expanded ? undefined : key)}>
        Semantic Notes <span>{expanded ? 'Close menu' : 'Menu'}</span>
      </button>
      <div id="workspace-menu" className={cn('min-h-0 flex-auto flex-col overflow-y-auto md:flex', expanded ? 'flex' : 'hidden')}>
        <ModelStatus />

        <div className="shrink-0 px-3 pb-2 pt-3">
          <div className="hidden items-center gap-2 px-1 md:flex">
            <span className="flex size-6 items-center justify-center rounded-md bg-primary/10 text-primary">
              <Sparkles className="size-3.5" />
            </span>
            <span className="text-sm font-semibold tracking-tight">Semantic Notes</span>
          </div>
          <button
            type="button"
            onClick={() => openPalette()}
            className="mt-3 flex w-full items-center gap-2 rounded-md border bg-background/70 px-2.5 py-1.5 text-xs text-muted-foreground shadow-sm hover:bg-accent hover:text-foreground"
          >
            <Search className="size-3.5" />
            <span className="flex-1 text-left">Search notes</span>
            <Kbd>{IS_MAC ? '⌘K' : 'Ctrl K'}</Kbd>
          </button>
        </div>

        <nav aria-label="Main" onClick={event => {
            if ((event.target as Element).closest('a')) setExpandedAt(undefined)
          }} className="shrink-0 px-2 pb-3 md:min-h-0 md:flex-1 md:overflow-y-auto">
          <div className="space-y-0.5">
            <NavItem to="/" icon={<FileText className="size-4" />} label="All notes" end />
            <NavItem to="/inbox" icon={<InboxIcon className="size-4" />} label="Inbox" badge={pendingCount} />
            <NavItem to="/map" icon={<MapIcon className="size-4" />} label="Map" />
          </div>

          <div className="mb-1 mt-5 px-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Tags
          </div>
          <TagTree />
        </nav>

        <div className="shrink-0 border-t p-2">
          <SettingsSheet />
        </div>
      </div>
    </aside>
  )
}
