import { useState } from 'react'
import { Collapsible } from 'radix-ui'
import { ChevronRight, Check } from 'lucide-react'
import type { TagNode, TagTreeData } from '../lib/tagTree'

type Props = {
  query?: string
  tree?: TagTreeData
  selected: string[]
  filter: (name: string) => void
}

export function TagTree({ tree, query = '', selected, filter }: Props) {
  const [collapsed, setCollapsed] = useState(new Set<string>())
  if (!tree) return <p role="status" className="px-2 text-xs">Loading tags…</p>
  if (!tree.roots.length) return <p className="px-2 py-1 text-xs text-muted-foreground">No tags yet.</p>

  const term = query.trim().replace(/^#/, '').toLowerCase()
  function matches(node: TagNode): boolean {
    return node.tag.name.toLowerCase().includes(term) || node.children.some(matches)
  }
  const roots = tree.roots.filter(matches)
  if (!roots.length) return <p role="status" className="px-3 text-xs">No matching tags</p>

  function branch({ tag, children, notes, invalid }: TagNode) {
    const key = term ? 'filter:' + tag.id : tag.id
    const open = !collapsed.has(key)
    const active = selected.includes(tag.name)
    const label = '#' + tag.name
    const count = notes.size + (notes.size === 1 ? ' note' : ' notes') + (children.length ? ' including descendants' : '')
    const row = (
      <button type="button" aria-pressed={active} onClick={() => filter(tag.name)}
        aria-label={`Filter by ${label}, ${count}`} title={label + ' · ' + count}
        className="flex min-w-0 flex-1 items-center gap-1 rounded-md px-1 py-1.5 text-left text-[.8125rem] text-muted-foreground hover:bg-accent hover:text-foreground aria-pressed:bg-accent aria-pressed:text-foreground">
        {active && <Check className="size-3 shrink-0" />}
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <span className="text-xs tabular-nums">{notes.size}</span>
      </button>
    )
    if (!children.some(matches)) return (
      <li key={tag.id} className="pl-6">
        <div className="flex">{row}</div>
        {invalid && <span className="px-1 text-xs text-muted-foreground">Invalid parent path</span>}
      </li>
    )
    return (
      <li key={tag.id}>
        <Collapsible.Root open={open} onOpenChange={expanded => setCollapsed(previous => {
          const next = new Set(previous)
          if (expanded) next.delete(key)
          else next.add(key)
          return next
        })}>
          <div className="flex items-center">
            <Collapsible.Trigger aria-label={(open ? 'Collapse ' : 'Expand ') + label}
              className="group grid size-6 shrink-0 place-items-center rounded hover:bg-accent">
              <ChevronRight className="size-3.5 group-data-[state=open]:rotate-90" />
            </Collapsible.Trigger>
            {row}
          </div>
          <Collapsible.Content className="ml-3 border-l pl-1">
            <ul aria-label={'Children of ' + label}>{children.filter(matches).map(branch)}</ul>
          </Collapsible.Content>
        </Collapsible.Root>
      </li>
    )
  }

  return <ul aria-label="Tags">{roots.map(branch)}</ul>
}
