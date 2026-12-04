import { describe, expect, it } from 'vitest'
import { Graph } from './graph'

describe('Graph.getConnectedNodeIds', () => {
  it('returns unique node IDs from edges, excluding isolated nodes', () => {
    const graph = new Graph(
      [
        { id: 'a', label: 'A' },
        { id: 'b', label: 'B' },
        { id: 'isolated', label: 'Isolated' },
      ],
      [
        { id: 'ab', sourceNodeId: 'a', targetNodeId: 'b' },
        { id: 'ba', sourceNodeId: 'b', targetNodeId: 'a' },
      ],
    )

    expect(graph.getConnectedNodeIds()).toEqual(new Set(['a', 'b']))
  })
})

describe('Graph cycle prevention', () => {
  const buildGraph = (): Graph => new Graph(
    [
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B' },
      { id: 'c', label: 'C' },
    ],
    [
      { id: 'ab', sourceNodeId: 'a', targetNodeId: 'b' },
      { id: 'bc', sourceNodeId: 'b', targetNodeId: 'c' },
    ],
  )

  it('detects a back-edge that would close a cycle', () => {
    const graph = buildGraph()

    expect(graph.wouldCreateCycle('c', 'a')).toBe(true)
  })

  it('detects a self-loop as a cycle', () => {
    const graph = buildGraph()

    expect(graph.wouldCreateCycle('a', 'a')).toBe(true)
  })

  it('allows an edge that does not form a cycle', () => {
    const graph = buildGraph()

    expect(graph.wouldCreateCycle('a', 'c')).toBe(false)
    expect(() => graph.addEdge('a', 'c')).not.toThrow()
  })

  it('rejects an edge that would create a cycle', () => {
    const graph = buildGraph()

    expect(() => graph.addEdge('c', 'a')).toThrow(/cycle/)
    expect(graph.edges).toHaveLength(2)
  })
})
