import { describe, expect, it } from 'vitest'
import {
  findFreeNodePosition,
  graphNodeHeight,
  graphNodeWidth,
  nodePositionFromCenter,
} from './node-geometry'

describe('nodePositionFromCenter', () => {
  it('converts a centre point to the node top-left', () => {
    expect(nodePositionFromCenter({ x: 200, y: 100 })).toEqual({
      x: 200 - graphNodeWidth / 2,
      y: 100 - graphNodeHeight / 2,
    })
  })

  it('clamps the node to the canvas origin', () => {
    expect(nodePositionFromCenter({ x: 10, y: 10 })).toEqual({ x: 0, y: 0 })
  })
})

describe('findFreeNodePosition', () => {
  it('uses the first canvas slot when it is unoccupied', () => {
    expect(findFreeNodePosition([], 600)).toEqual({ x: 16, y: 16 })
  })

  it('chooses a slot that does not overlap existing nodes', () => {
    const occupied = [
      { x: 16, y: 16 },
      { x: 16 + graphNodeWidth + 20, y: 16 },
    ]

    const position = findFreeNodePosition(occupied, 600)

    expect(occupied.some((other) =>
      position.x < other.x + graphNodeWidth + 20
      && position.x + graphNodeWidth + 20 > other.x
      && position.y < other.y + graphNodeHeight + 20
      && position.y + graphNodeHeight + 20 > other.y,
    )).toBe(false)
  })
})
