import type { Graph } from '@/engine/api'

type Point = { x: number; y: number }
type Disc = Point & { r: number }
export type Target = Point & { radius: number; major: boolean; grouped: boolean }

// Pack genuine groups before filling the remaining space with pairs and single notes.
// The golden angle avoids horizontal rows without introducing random motion on reload.
const angle = Math.PI * (3 - Math.sqrt(5))
export function clusterTargets(graph: Graph, colors: Map<number, string>, turn = 0) {
  const targets = new Map<string, Target>()
  const byId = new Map(graph.nodes.map(n => [n.id, n]))
  const groups = graph.clusters.map(c => c.noteIds.flatMap(id => byId.get(id) ?? []))
    .filter(g => g.length > 1).sort((a,b) =>
      Number(colors.has(b[0].cluster)) - Number(colors.has(a[0].cluster)) || b.length - a.length)
  const grouped = new Set(groups.flat().map(n => n.id))
  groups.push(...graph.nodes.filter(n => !grouped.has(n.id)).map(n => [n]))
  const packed: Disc[] = []
  for (const [i, members] of groups.entries()) {
    const count = members.length
    const major = count > 1 && colors.has(members[0].cluster)
    const step = major ? 19 : 11
    const extent = count === 1 ? 0 : count <= 5 ? step * Math.sqrt(count) * .72 : step * Math.sqrt(count)
    const r = extent + (major ? 46 : count > 1 ? 20 : 12)
    let x = 0, y = 0
    for (let k = 0; ; k++) {
      const a = k * angle + i * .53 + turn
      x = 1.28 * Math.cos(a) * Math.sqrt(k) * 8
      y = Math.sin(a) * Math.sqrt(k) * 8
      if (packed.every(d => (x-d.x)**2 + (y-d.y)**2 >= (d.r+r)**2)) break
    }
    packed.push({ x, y, r })
    members.forEach((n,j) => {
      const a = i * angle + turn + (count <= 5 ? j * 2 * Math.PI / count : j * angle)
      const distance = count <= 5 ? extent : step * Math.sqrt(j)
      targets.set(n.id, {
        x: x + Math.cos(a) * distance, y: y + Math.sin(a) * distance,
        radius: Math.min(13, n.radius * 1.65) * (major ? 1 : count > 1 ? .64 : .33),
        major, grouped: count > 1,
      })
    })
  }
  return targets
}

type Particle = { id: string; radius: number; x?: number; y?: number; vx?: number; vy?: number }
export function clusterForce(targets: Map<string, Target>) {
  let nodes: Particle[] = []
  const force = (alpha: number) => {
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i]
      const target = targets.get(a.id)!
      a.vx = (a.vx ?? 0) + (target.x - a.x!) * .55 * alpha
      a.vy = (a.vy ?? 0) + (target.y - a.y!) * .55 * alpha
      for (let j = 0; j < i; j++) {
        const b = nodes[j]
        const gap = a.radius + b.radius + 5
        const dx = a.x! - b.x!, dy = a.y! - b.y!
        if (Math.abs(dx) >= gap || Math.abs(dy) >= gap) continue
        const d = Math.hypot(dx, dy)
        if (d >= gap) continue
        const correction = (gap - d) * .48
        const px = d ? correction * dx / d : correction
        const py = d ? correction * dy / d : 0
        a.vx += px
        a.vy += py
        b.vx = (b.vx ?? 0) - px
        b.vy = (b.vy ?? 0) - py
      }
    }
  }
  force.initialize = (all: Particle[]) => { nodes = all }
  return force
}
