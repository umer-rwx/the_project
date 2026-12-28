import type { Graph } from '@/engine/api'

export function connections(graph: Graph, id: string | null) {
  const adjacent = new Set<string>()
  for (const { a, b } of graph.edges) {
    if (a === id) adjacent.add(b)
    if (b === id) adjacent.add(a)
  }
  return adjacent
}

export function remainingGroups(graph: Graph, colors: Map<number, string>) {
  const groups = graph.clusters.filter(c => c.noteIds.length > 1 && !colors.has(c.id))
  const grouped = new Set(graph.clusters.filter(c => c.noteIds.length > 1).flatMap(c => c.noteIds))
  return { groups: groups.length, members: groups.reduce((n, c) => n + c.noteIds.length, 0),
    individual: graph.nodes.filter(n => !grouped.has(n.id)).length }
}

export type Box = { x: number; y: number; w: number; h: number }

// Coordinates and half-extents in CSS pixels, independent of zoom and device scale.
export function placeLabel(box: Box, offsets: number[], occupied: Box[], width: number, height: number) {
  const { x, w, h } = box
  if (x < w || x + w > width) return
  for (const offset of offsets) {
    const y = box.y + offset
    if (y < h || y + h > height) continue
    if (occupied.every(b => Math.abs(b.x - x) >= b.w + w || Math.abs(b.y - y) >= b.h + h)) {
      occupied.push({ ...box, y })
      return y
    }
  }
}
