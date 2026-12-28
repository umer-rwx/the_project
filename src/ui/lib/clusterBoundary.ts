type Point = { x?: number; y?: number; radius: number }

// Presentation only. Skip dispersed groups and rings that touch a nonmember.
export function clusterBoundary(members: Point[], all: Point[], scale: number, minimum = 3, padding = 6) {
  if (members.length < minimum || !all.every(p => p.x !== undefined && p.y !== undefined)) return
  const x = members.reduce((sum, p) => sum + p.x!, 0) / members.length
  const y = members.reduce((sum, p) => sum + p.y!, 0) / members.length
  const distance = (p: Point) => Math.hypot(p.x! - x, p.y! - y)
  const size = (p: Point) => p.radius / Math.min(1, scale)
  const radius = Math.max(...members.map(p => distance(p) + size(p))) + padding / scale
  if (radius * scale > 100) return
  if (all.some(p => !members.includes(p) && distance(p) <= radius + size(p))) return
  return { x, y, radius }
}
