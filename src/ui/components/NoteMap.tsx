import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import ForceGraph2D, { type ForceGraphMethods, type LinkObject, type NodeObject } from 'react-force-graph-2d'
import { relatedNotes, saveGraphPositions, type Graph, type GraphEdge, type GraphNode } from '@/engine/api'
import { clusterBoundary } from '../lib/clusterBoundary'
import { useReducedMotion, type MapTheme } from '../lib/mapTheme'

type Node = NodeObject<GraphNode>
type Link = LinkObject<GraphNode, Omit<GraphEdge, 'a' | 'b'>>
interface Layout { nodes: Node[]; links: Link[]; moving: boolean }

/** Below this many placed notes the whole map is laid out again (README 5.12). */
const STABLE_FROM = 15
const TICKS = 250
/** Pull towards the middle, so notes without edges do not drift out of view. */
const GRAVITY = 0.08
const placed = (node: Node) => node.x !== undefined && node.y !== undefined

/** d3 reads fx and fy from the node objects themselves, so they are cleared in place. */
function unpin(nodes: Node[]) {
  for (const node of nodes) {
    node.fx = undefined
    node.fy = undefined
  }
}

function gravity() {
  let nodes: Node[] = []
  const pull = (alpha: number) => {
    for (const node of nodes) {
      node.vx = (node.vx ?? 0) - (node.x ?? 0) * GRAVITY * alpha
      node.vy = (node.vy ?? 0) - (node.y ?? 0) * GRAVITY * alpha
    }
  }
  pull.initialize = (all: Node[]) => { nodes = all }
  return pull
}

/** Zoomed out, dots keep their size on screen instead of shrinking to specks. */
const drawnRadius = (node: Node, scale: number) => node.radius / Math.min(1, scale)

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/**
 * Keeps every note where it was and settles only notes that have no position
 * yet, starting each at the mean position of its three most similar notes.
 */
async function layOut(graph: Graph, previous: Node[], fresh: boolean): Promise<Layout> {
  const before = new Map(previous.map((node) => [node.id, node]))
  const nodes: Node[] = graph.nodes.map((node) => {
    if (fresh) return { ...node, x: undefined, y: undefined }
    const old = before.get(node.id)
    return old && placed(old) ? { ...node, x: old.x, y: old.y } : { ...node }
  })
  const links: Link[] = graph.edges.map(({ a, b, ...edge }) => ({ source: a, target: b, ...edge }))
  const anchors = new Map(nodes.filter(placed).map((node) => [node.id, node]))
  const unplaced = nodes.filter((node) => !placed(node))
  if (unplaced.length === 0) return { nodes, links, moving: false }
  if (anchors.size < STABLE_FROM) {
    return { nodes: nodes.map((node) => ({ ...node, x: undefined, y: undefined })), links, moving: true }
  }
  for (const node of unplaced) {
    const near = (await relatedNotes(node.id, 3)).flatMap((hit) => anchors.get(hit.noteId) ?? [])
    if (!near.length) continue
    // A small offset keeps the new note from starting exactly on a neighbour.
    node.x = near.reduce((sum, other) => sum + other.x!, 0) / near.length + 5
    node.y = near.reduce((sum, other) => sum + other.y!, 0) / near.length + 5
  }
  for (const node of anchors.values()) {
    node.fx = node.x
    node.fy = node.y
  }
  return { nodes, links, moving: true }
}

export function NoteMap({ selected, graph, colorOf, tagNames, labels, theme, relayout, onOpen }: {
  selected: string | null
  graph: Graph
  colorOf: Map<number, string>
  tagNames: Map<string, string>
  labels: boolean
  theme: MapTheme
  /** Increase to discard the saved layout and compute a new one. */
  relayout: number
  onOpen: (noteId: string) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const force = useRef<ForceGraphMethods<Node, Link> | undefined>(undefined)
  const current = useRef<Node[]>([])
  const lastRelayout = useRef(relayout)
  const fitted = useRef(false)
  const [size, setSize] = useState<{ width: number; height: number; labelSize: number } | null>(null)
  const [layout, setLayout] = useState<Layout | null>(null)
  const reduced = useReducedMotion()

  useEffect(() => {
    const element = box.current!
    function measure() {
      const style = getComputedStyle(document.documentElement)
      const labelSize = parseFloat(style.fontSize) * parseFloat(style.getPropertyValue('--map-label-size'))
        * Number(style.getPropertyValue('--map-label-scale'))
      setSize({ width: element.clientWidth, height: element.clientHeight, labelSize })
    }
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    window.addEventListener('appearancechange', measure)
    return () => {
      observer.disconnect()
      window.removeEventListener('appearancechange', measure)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    const fresh = relayout !== lastRelayout.current
    void layOut(graph, current.current, fresh).then((next) => {
      if (cancelled) return
      lastRelayout.current = relayout
      if (fresh) fitted.current = false
      current.current = next.nodes
      setLayout(next)
    })
    return () => { cancelled = true }
  }, [graph, relayout])

  const ready = layout !== null && size !== null
  useEffect(() => {
    if (!ready || !force.current) return
    const link = force.current.d3Force('link')
    link?.distance((edge: Link) => 30 + (1 - edge.w) * 170)
    link?.strength((edge: Link) => 0.2 + 0.6 * edge.w)
    force.current.d3Force('charge')?.strength(-60)
    force.current.d3Force('gravity', gravity())
  }, [ready, layout])

  const save = useCallback(() => {
    void saveGraphPositions(current.current.filter(placed).map((node) => ({ id: node.id, x: node.x!, y: node.y! })))
  }, [])

  const handleStop = useCallback(() => {
    unpin(current.current)
    save()
    if (!fitted.current) {
      fitted.current = true
      force.current?.zoomToFit(reduced ? 0 : 300, 40)
    }
  }, [save, reduced])

  const identifiers = useMemo(() => new Map([...colorOf.keys()].map((id, i) => [id, i + 1])), [colorOf])
  const clusterLabels = useMemo(() => {
    const byId = new Map(layout?.nodes.map((node) => [node.id, node]))
    return graph.clusters
      .filter((cluster) => identifiers.has(cluster.id))
      .map((cluster) => ({ label: identifiers.get(cluster.id) + '  ' + cluster.label, nodes: cluster.noteIds.flatMap((id) => byId.get(id) ?? []) }))
  }, [graph, layout, identifiers])

  const drawGroups = useCallback((ctx: CanvasRenderingContext2D, scale: number) => {
    if (!layout) return
    for (const { nodes } of clusterLabels) {
      const ring = clusterBoundary(nodes, layout.nodes, scale)
      if (!ring) continue
      const color = colorOf.get(nodes[0].cluster)
      if (!color) continue
      ctx.beginPath()
      ctx.arc(ring.x, ring.y, ring.radius, 0, 2 * Math.PI)
      ctx.fillStyle = color + '14'
      ctx.strokeStyle = color + '88'
      ctx.lineWidth = 1 / scale
      ctx.fill()
      ctx.stroke()
    }
  }, [clusterLabels, layout, colorOf])

  const drawNode = useCallback((node: Node, ctx: CanvasRenderingContext2D, scale: number) => {
    ctx.beginPath()
    ctx.arc(node.x!, node.y!, drawnRadius(node, scale), 0, 2 * Math.PI)
    ctx.fillStyle = colorOf.get(node.cluster) ?? theme.other
    ctx.fill()
    ctx.lineWidth = (theme.high ? 2 : 1) / scale
    ctx.strokeStyle = theme.ink
    ctx.stroke()
    if (selected === node.id) {
      ctx.beginPath()
      ctx.arc(node.x!, node.y!, drawnRadius(node, scale) + 4 / scale, 0, 2 * Math.PI)
      ctx.lineWidth = 2 / scale
      ctx.stroke()
    }
    if (scale < 2) return
    ctx.font = `${size!.labelSize / scale}px "IBM Plex Sans", sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    ctx.fillStyle = theme.ink
    ctx.fillText(node.title.slice(0, 32), node.x!, node.y! + node.radius + 3 / scale)
  }, [colorOf, theme, selected, size])

  const drawLabels = useCallback((ctx: CanvasRenderingContext2D, scale: number) => {
    if (!labels) return
    ctx.font = `600 ${size!.labelSize / scale}px "IBM Plex Sans", sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineJoin = 'round'
    const occupied: { x: number; y: number; half: number }[] = []
    for (const { label, nodes } of clusterLabels) {
      const at = nodes.filter(placed)
      if (!at.length) continue
      const x = at.reduce((sum, node) => sum + node.x!, 0) / at.length
      const center = at.reduce((sum, node) => sum + node.y!, 0) / at.length
      const step = (size!.labelSize + 6) / scale
      const half = (ctx.measureText(label).width / 2 + 3) / scale
      const y = [0, -1, 1].map(offset => center + offset * step).find(candidate =>
        occupied.every(other => Math.abs(candidate - other.y) >= step || Math.abs(x - other.x) >= half + other.half) &&
        !layout?.nodes.some(node => placed(node) && Math.abs(x - node.x!) < half + drawnRadius(node, scale)
          && Math.abs(candidate - node.y!) < step / 2 + drawnRadius(node, scale)))
      if (y === undefined) continue
      occupied.push({ x, y, half })
      ctx.lineWidth = 4 / scale
      ctx.strokeStyle = theme.surface
      ctx.strokeText(label, x, y)
      ctx.fillStyle = theme.ink
      ctx.fillText(label, x, y)
    }
  }, [clusterLabels, labels, theme, size, layout])

  const explain = useCallback((link: Link) => {
    const [a, b] = [link.source as Node, link.target as Node]
    const shared = a.tagIds.filter((id) => b.tagIds.includes(id)).map((id) => `#${tagNames.get(id) ?? id}`)
    return [
      `<strong>${escapeHtml(a.title)}</strong> and <strong>${escapeHtml(b.title)}</strong>`,
      `Similarity ${link.cos.toFixed(2)}, edge weight ${link.w.toFixed(2)}`,
      shared.length ? `Shared tags: ${escapeHtml(shared.join(', '))}` : 'No shared tags',
      link.linked ? 'Joined by a wikilink' : 'No wikilink',
    ].join('<br>')
  }, [tagNames])

  return (
    <div ref={box} className="absolute inset-0 overflow-hidden" role="img" aria-label={`Map of ${graph.nodes.length} notes`}>
      {ready ? (
        <ForceGraph2D<Node, Link>
          ref={force}
          width={size.width}
          height={size.height}
          graphData={layout}
          nodeCanvasObject={drawNode}
          nodePointerAreaPaint={(node, color, ctx, scale) => {
            ctx.fillStyle = color
            ctx.beginPath()
            ctx.arc(node.x!, node.y!, drawnRadius(node, scale) + 2 / scale, 0, 2 * Math.PI)
            ctx.fill()
          }}
          nodeLabel={(node) => escapeHtml(node.title || 'Untitled') + ' / ' + (identifiers.has(node.cluster) ? 'Cluster ' + identifiers.get(node.cluster) : 'Other')}
          linkLabel={explain}
          linkWidth={(link) => (link.linked ? 1.4 : 1)}
          linkLineDash={(link) => (link.linked ? null : [2, 3])}
          linkColor={(link) => `rgba(${theme.edge},${theme.high ? (link.linked ? 1 : 0.72) : link.linked ? 0.68 : Math.max(0.24, link.w * 0.6)})`}
          linkHoverPrecision={6}
          onRenderFramePre={drawGroups}
          onRenderFramePost={drawLabels}
          onNodeClick={(node) => onOpen(node.id)}
          onNodeDragEnd={save}
          onEngineStop={handleStop}
          warmupTicks={layout.moving && reduced ? TICKS : 0}
          cooldownTicks={layout.moving && !reduced ? TICKS : 0}
        />
      ) : null}
    </div>
  )
}
