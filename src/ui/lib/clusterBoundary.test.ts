import { expect, it } from 'vitest'
import { clusterBoundary } from './clusterBoundary'

const group = [-10, 0, 10].map(x => ({ x, y: 0, radius: 3 }))

it('pads a compact cluster without moving its notes', () => {
  expect(clusterBoundary(group, group, 1)).toEqual({ x: 0, y: 0, radius: 19 })
  expect(group.map(p => p.x)).toEqual([-10, 0, 10])
})

it('suppresses a boundary that would include or touch another note', () => {
  for (const x of [1, 22]) {
    expect(clusterBoundary(group, [...group, { x, y: 0, radius: 3 }], 1)).toBeUndefined()
  }
})

it('omits incomplete, small and dispersed groups', () => {
  expect(clusterBoundary(group, [...group, { radius: 2 }], 1)).toBeUndefined()
  expect(clusterBoundary(group.slice(1), group, 1)).toBeUndefined()
  expect(clusterBoundary(group, group, 10)).toBeUndefined()
})
