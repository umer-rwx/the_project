import { Minus, Plus, Pause, Play, Maximize2, LocateFixed } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { placeLabel, type Box } from '../lib/mapDisplay'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import ForceGraph2D, { type ForceGraphMethods, type LinkObject, type NodeObject } from 'react-force-graph-2d'
import { saveGraphPositions, type Graph, type GraphEdge, type GraphNode } from '@/engine/api'
import { clusterForce, clusterTargets, type Target } from '../lib/mapLayout'
import { clusterBoundary } from '../lib/clusterBoundary'
import { useReducedMotion, type MapTheme } from '../lib/mapTheme'

type Node = NodeObject<GraphNode>
type Link = LinkObject<GraphNode, Omit<GraphEdge, 'a' | 'b'>>
interface Layout { nodes: Node[]; links: Link[]; moving: boolean; targets: Map<string, Target> }

const TICKS = 85
const placed = (node: Node) => node.x !== undefined && node.y !== undefined
const drawnRadius = (node: Node, scale: number) => node.radius / Math.min(1, Math.max(.78, scale))

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function layOut(graph: Graph, previous: Node[], fresh: boolean, targets: Map<string, Target>): Layout {
  const old = new Map(previous.map(n => [n.id, n]))
  // A saved, scattered layout predates group positioning. Retain cohesive layouts and user drags.
  const saved = new Map(graph.nodes.map(n => [n.id, n]))
  const groups = graph.clusters.filter(c => c.noteIds.length > 1)
  const dispersed = groups.filter(c => {
    const first = saved.get(c.noteIds[0])
    return first && placed(first) && c.noteIds.some(id => {
      const n = saved.get(id)
      return n && placed(n) && Math.hypot(n.x! - first.x!, n.y! - first.y!) > 55 * Math.sqrt(c.noteIds.length)
    })
  })
  const reset = fresh || (!previous.length && dispersed.length > groups.length / 3)
  let moving = reset
  const nodes = graph.nodes.map(n => {
    const t = targets.get(n.id)!
    const before = old.get(n.id) ?? n
    const keep = !reset && placed(before)
    if (!keep) moving = true
    return { ...n, radius: t.radius, x: keep ? before.x : t.x, y: keep ? before.y : t.y }
  })
  const links = graph.edges.map(({ a, b, ...edge }) => ({ source: a, target: b, ...edge }))
  return { nodes, links, moving, targets }
}

export function NoteMap({ selected, highlighted, graph, colorOf, tagNames, labels, theme, relayout, adjacent, paused, onPause, onOpen }: {
  highlighted: number | null
  adjacent: Set<string>
  paused: boolean
  onPause: (value: boolean) => void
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
  const manualCamera = useRef(false)
  const overviewZoom = useRef(1)
  const takeControl = () => { manualCamera.current = true }
  const fitOverview = useCallback(() => {
    const api = force.current
    if (!api) return
    api.zoomToFit(0, 54)
    overviewZoom.current = api.zoom()
    fitted.current = true
    manualCamera.current = false
  }, [])
  const [size, setSize] = useState<{ width: number; height: number; labelSize: number } | null>(null)
  const [layout, setLayout] = useState<Layout | null>(null)
  const [hover, setHover] = useState<string | null>(null)
  const [resumed, setResumed] = useState<Layout | null>(null)
  const resumeRequested = useRef(false)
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
    const next = layOut(graph, current.current, fresh, clusterTargets(graph, colorOf, relayout))
    queueMicrotask(() => {
      if (cancelled) return
      lastRelayout.current = relayout
      if (fresh) { fitted.current = false; manualCamera.current = false }
      current.current = next.nodes
      setLayout(next)
    })
    return () => { cancelled = true }
  }, [graph, relayout, colorOf])

  // Wait for the canvas to apply its new dimensions before fitting across pane breakpoints.
  const width = size?.width
  const previousWidth = useRef<number | undefined>(undefined)
  useEffect(() => {
    const before = previousWidth.current
    if (!width) return
    if (!before || !fitted.current || (before < 540) === (width < 540)) {
      previousWidth.current = width
      return
    }
    const timer = window.setTimeout(() => {
      previousWidth.current = width
      if (!manualCamera.current) fitOverview()
    }, 120)
    return () => window.clearTimeout(timer)
  }, [width, fitOverview])

  const ready = layout !== null && size !== null
  useEffect(() => {
    if (!ready || !force.current || !layout) return
    const link = force.current.d3Force('link')
    link?.distance((edge: Link) => 28 + (1 - edge.w) * 85)
    link?.strength((edge: Link) => .005 + .012 * edge.w)
    force.current.d3Force('charge')?.strength(-4)
    force.current.d3Force('clusters', clusterForce(layout.targets))
  }, [ready, layout])

  // A zero cooldown stops physics but leaves the canvas responsive to camera and pointer events.
  useEffect(() => {
    if (paused || !resumeRequested.current) return
    resumeRequested.current = false
    force.current?.d3ReheatSimulation()
  }, [paused])

  const save = useCallback(() => {
    void saveGraphPositions(current.current.filter(placed).map((node) => ({ id: node.id, x: node.x!, y: node.y! })))
  }, [])

  const handleStop = useCallback(() => {
    save()
    if (!fitted.current && !manualCamera.current && !paused && !selected) fitOverview()
  }, [save, fitOverview, paused, selected])

  const identifiers = useMemo(() => new Map([...colorOf.keys()].map((id, i) => [id, i + 1])), [colorOf])
  const clusterLabels = useMemo(() => {
    const byId = new Map(layout?.nodes.map((node) => [node.id, node]))
    return graph.clusters
      .filter((cluster) => identifiers.has(cluster.id))
      .map((cluster) => ({ label: identifiers.get(cluster.id) + '  ' + cluster.label.replace(/(^|\s)\S/g, part => part.toUpperCase()), nodes: cluster.noteIds.flatMap((id) => byId.get(id) ?? []) }))
  }, [graph, layout, identifiers])

  const drawGroups = useCallback((ctx: CanvasRenderingContext2D, scale: number) => {
    if (!layout || selected) return
    for (const { nodes } of clusterLabels) {
      const ring = clusterBoundary(nodes, layout.nodes, scale, 2, 13)
      if (!ring) continue
      const color = colorOf.get(nodes[0].cluster)
      if (!color || (highlighted !== null && highlighted !== nodes[0].cluster)) continue
      ctx.beginPath()
      ctx.arc(ring.x, ring.y, ring.radius, 0, 2 * Math.PI)
      ctx.fillStyle = color + '2b'
      ctx.strokeStyle = color + '95'
      ctx.lineWidth = 1 / scale
      ctx.fill()
      ctx.stroke()
    }
  }, [clusterLabels, layout, colorOf, selected, highlighted])

  const drawNode = useCallback((node: Node, ctx: CanvasRenderingContext2D, scale: number) => {
    ctx.save()
    const neighbour = adjacent.has(node.id)
    const target = layout?.targets.get(node.id)
    if (!target?.grouped && !theme.high) ctx.globalAlpha = .62
    if (highlighted !== null && highlighted !== node.cluster) ctx.globalAlpha = .14
    if (selected && !neighbour && selected !== node.id && node.id !== hover) ctx.globalAlpha = theme.high ? .58 : .27
    ctx.beginPath()
    ctx.arc(node.x!, node.y!, drawnRadius(node, scale), 0, 2 * Math.PI)
    ctx.fillStyle = colorOf.get(node.cluster) ?? (target?.grouped ? theme.small : theme.other)
    ctx.fill()
    ctx.lineWidth = (theme.high ? 2 : 1) / scale
    ctx.strokeStyle = theme.ink
    if (theme.high) ctx.stroke()
    if (selected === node.id || neighbour || node.id === hover) {
      ctx.beginPath()
      ctx.arc(node.x!, node.y!, drawnRadius(node, scale) + 4 / scale, 0, 2 * Math.PI)
      ctx.lineWidth = (selected === node.id ? 3 : 1) / scale
      ctx.stroke()
    }
    ctx.restore()
  }, [colorOf, theme, selected, adjacent, hover, layout, highlighted])

  const drawLabels = useCallback((ctx: CanvasRenderingContext2D, scale: number) => {
    if (!size || !layout || !force.current) return
    const { width, height, labelSize } = size
    const visible = layout.nodes.filter(placed).map(node => {
      const { x, y } = force.current!.graph2ScreenCoords(node.x!, node.y!)
      const r = drawnRadius(node, scale) * scale + 3
      return { node, x, y, w: r, h: r }
    }).filter(p => p.x >= 0 && p.x <= width && p.y >= 0 && p.y <= height)
    // During inspection, let foreground labels cover faded background dots.
    const occupied: Box[] = visible.filter(p => !selected || p.node.id === selected || p.node.id === hover || adjacent.has(p.node.id))
    ctx.save()
    ctx.font = '600 ' + labelSize / scale + 'px "IBM Plex Sans", sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineJoin = 'round'
    ctx.lineWidth = 4 / scale
    ctx.strokeStyle = theme.surface
    ctx.fillStyle = theme.ink
    const render = (title: string, x: number, y: number, gap: number) => {
      let text = title || 'Untitled'
      const limit = Math.min(width - 18, labelSize * 14)
      if (ctx.measureText(text).width * scale > limit) {
        const chars = Array.from(text).slice(0, 48)
        while (chars.length && ctx.measureText(chars.join('') + '…').width * scale > limit) chars.pop()
        text = chars.join('') + '…'
      }
      const w = ctx.measureText(text).width * scale / 2 + 5
      const h = labelSize * .65 + 2
      const offset = gap + h + 2
      const offsets = gap ? [offset, -offset] : [0, -2*h, 2*h, -4*h, 4*h]
      let at = placeLabel({ x, y, w, h }, offsets, occupied, width, height)
      if (gap && at === undefined) {
        for (const side of [1, -1]) {
          const sideX = x + side * (gap + w + 2)
          at = placeLabel({ x: sideX, y, w, h }, [0], occupied, width, height)
          if (at !== undefined) { x = sideX; break }
        }
      }
      if (at === undefined) return
      const pos = force.current!.screen2GraphCoords(x, at)
      ctx.strokeText(text, pos.x, pos.y)
      ctx.fillText(text, pos.x, pos.y)
    }
    const priority = (id: string) => id === selected ? 3 : id === hover ? 2 : adjacent.has(id) ? 1 : 0
    for (const p of visible.sort((a,b) => priority(b.node.id) - priority(a.node.id))) {
      if (priority(p.node.id)) render(p.node.title, p.x, p.y, p.h)
    }
    if (labels && !selected) for (const { label, nodes } of clusterLabels) {
      if (!nodes.length || !nodes.every(placed) || (highlighted !== null && highlighted !== nodes[0].cluster)) continue
      const center = force.current.graph2ScreenCoords(
        nodes.reduce((sum,n) => sum + n.x!, 0) / nodes.length,
        nodes.reduce((sum,n) => sum + n.y!, 0) / nodes.length)
      const extent = Math.max(...nodes.map(n => force.current!.graph2ScreenCoords(n.x!, n.y!).y + drawnRadius(n, scale) * scale))
      render(label, center.x, extent + labelSize + 9, 0)
    }
    if (!selected && scale > overviewZoom.current * 1.45) {
      for (const p of visible) {
        if (!priority(p.node.id) && (highlighted === null || highlighted === p.node.cluster)) {
          render(p.node.title, p.x, p.y, p.h)
        }
      }
    }
    ctx.restore()
  }, [clusterLabels, labels, theme, size, layout, adjacent, selected, hover, highlighted])

  const connected = (link: Link) => selected && ((link.source as Node).id === selected || (link.target as Node).id === selected)
  const duration = reduced ? 0 : 200
  function zoom(factor: number) {
    takeControl()
    const api = force.current
    if (api) api.zoom(api.zoom() * factor, duration)
  }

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
    <>
    <div ref={box} onWheelCapture={takeControl} onPointerDownCapture={takeControl} className="absolute inset-0 overflow-hidden" role="img" aria-label={`Map of ${graph.nodes.length} notes`}>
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
            ctx.arc(node.x!, node.y!, Math.max(7 / scale, drawnRadius(node, scale) + 2 / scale), 0, 2 * Math.PI)
            ctx.fill()
          }}
          nodeLabel={(node) => escapeHtml(node.title || 'Untitled') + ' / ' + (identifiers.has(node.cluster) ? 'Cluster ' + identifiers.get(node.cluster) : 'Note')}
          linkLabel={explain}
          linkWidth={(link) => connected(link) ? 2 : link.linked ? 1.1 : .8}
          linkLineDash={(link) => (link.linked ? null : [2, 3])}
          linkColor={link => 'rgba(' + theme.edge + ',' + (connected(link) ? 1 : selected || highlighted !== null ? .055 : theme.high ? .72 : (link.source as Node).cluster !== (link.target as Node).cluster ? (link.linked ? .19 : .095) : link.linked ? .32 : .21) + ')'}
          linkHoverPrecision={6}
          onRenderFramePre={drawGroups}
          onRenderFramePost={drawLabels}
          onNodeClick={(node) => onOpen(node.id)}
          onNodeHover={node => setHover(node?.id ?? null)}
          onNodeDragEnd={() => onPause(true)}
          onEngineStop={handleStop}
          d3AlphaDecay={.075}
          warmupTicks={0}
          cooldownTicks={paused || reduced || (!layout.moving && resumed !== layout) ? 0 : TICKS}
          d3AlphaMin={.002}
        />
      ) : null}
    </div>
    <div role="group" aria-label="Map controls" className="absolute bottom-3 left-3 flex max-w-[95%] flex-wrap items-center rounded-md border bg-card p-1 shadow-sm">
      <Button size="sm" variant="ghost" disabled={!ready || reduced} title={reduced ? 'Reduced motion is enabled' : paused ? 'Resume layout movement' : 'Pause layout movement'}
        onClick={() => { if (paused) setResumed(layout); resumeRequested.current = paused; onPause(!paused) }}>
        {paused || reduced ? <Play /> : <Pause />}{reduced ? 'Still' : paused ? 'Resume' : 'Pause'}
      </Button>
      <Button size="icon-sm" variant="ghost" aria-label="Zoom out" title="Zoom out" onClick={() => zoom(.75)}><Minus /></Button>
      <Button size="icon-sm" variant="ghost" aria-label="Zoom in" title="Zoom in" onClick={() => zoom(1.33)}><Plus /></Button>
      <Button size="icon-sm" variant="ghost" aria-label="Fit all" title="Fit all" onClick={fitOverview}><Maximize2 /></Button>
      <Button size="icon-sm" variant="ghost" aria-label="Reset view" title="Reset view" onClick={() => {
        takeControl()
        force.current?.centerAt(0, 0, duration)
        force.current?.zoom(1, duration)
      }}><LocateFixed /></Button>
      {selected && <Button size="sm" variant="ghost" title="Fit the selected note and its connections" onClick={() => { takeControl(); force.current?.zoomToFit(duration, 64, n => n.id === selected || adjacent.has(n.id)) }}>Focus connections</Button>}
    </div>
    </>
  )
}
