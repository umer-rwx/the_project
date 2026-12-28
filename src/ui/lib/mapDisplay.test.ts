import { clusterTargets, clusterForce } from './mapLayout'
import { expect, it } from 'vitest'
import type { Graph } from '@/engine/api'
import { connections, placeLabel, remainingGroups, type Box } from './mapDisplay'

const graph = {
  nodes: ['a','b','c','d','e'].map(id => ({ id })),
  edges: [{ a: 'a', b: 'b' }, { a: 'c', b: 'a' }, { a: 'c', b: 'e' }],
  clusters: [{ id: 1, noteIds: ['a','b'] }, { id: 2, noteIds: ['c','d'] }, { id: 3, noteIds: ['e'] }],
} as Graph

it('highlights both edge directions without adding indirect or same-group neighbours', () => {
  expect([...connections(graph, 'a')]).toEqual(['b','c'])
  expect([...connections(graph, 'd')]).toEqual([])
  expect(connections(graph, null).size).toBe(0)
})
it('counts additional groups separately from individual notes', () => {
  expect(remainingGroups(graph, new Map([[1, 'green']]))).toEqual({ groups: 1, members: 2, individual: 1 })
})
it('reserves label space by priority and skips blocked or clipped labels', () => {
  const used: Box[] = []
  const box = { x: 30, y: 40, w: 20, h: 8 }
  expect(placeLabel(box, [10,-10], used, 100, 100)).toBe(50)
  expect(placeLabel(box, [10,-10], used, 100, 100)).toBe(30)
  expect(placeLabel(box, [10,-10], used, 100, 100)).toBeUndefined()
  expect(placeLabel({ ...box, x: 99 }, [0], used, 100, 100)).toBeUndefined()
})

it('packs true members and separates different groups without changing edges', () => {
  const input = { ...graph, nodes: graph.nodes.map((n,i) => ({ ...n, cluster: Math.floor(i/2)+1, radius: 6 })) }
  const points = clusterTargets(input, new Map([[1, 'green']]))
  const distance = (a: string,b: string) => Math.hypot(points.get(a)!.x-points.get(b)!.x, points.get(a)!.y-points.get(b)!.y)
  expect(distance('a','b')).toBeLessThan(distance('a','c'))
  expect(points.get('e')?.grouped).toBe(false)
  expect(points.get('a')!.radius).toBeGreaterThan(points.get('c')!.radius)
  const nodes = ['a','b'].map(id => ({ id, radius: 6, x: 0, y: 0, vx: 0, vy: 0 }))
  const force = clusterForce(points)
  force.initialize(nodes)
  force(0)
  expect(nodes[0].vx).toBeLessThan(nodes[1].vx)
})
