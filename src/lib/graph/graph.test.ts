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

describe('Graph redundant edge detection', () => {
  it('flags a transitive shortcut as redundant', () => {
    // C→A, C→B, B→A : C→A is redundant (C→B→A exists)
    const graph = new Graph(
      [
        { id: 'a', label: 'A' },
        { id: 'b', label: 'B' },
        { id: 'c', label: 'C' },
      ],
      [
        { id: 'ca', sourceNodeId: 'c', targetNodeId: 'a' },
        { id: 'cb', sourceNodeId: 'c', targetNodeId: 'b' },
        { id: 'ba', sourceNodeId: 'b', targetNodeId: 'a' },
      ],
    )

    expect(graph.findRedundantEdgeIds()).toEqual(new Set(['ca']))
  })

  it('returns an empty set when no edge is redundant', () => {
    const graph = new Graph(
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

    expect(graph.findRedundantEdgeIds()).toEqual(new Set())
  })

  it('flags multiple redundant edges in a diamond', () => {
    // A→B, A→C, B→D, C→D, A→D : A→D is redundant
    const graph = new Graph(
      [
        { id: 'a', label: 'A' },
        { id: 'b', label: 'B' },
        { id: 'c', label: 'C' },
        { id: 'd', label: 'D' },
      ],
      [
        { id: 'ab', sourceNodeId: 'a', targetNodeId: 'b' },
        { id: 'ac', sourceNodeId: 'a', targetNodeId: 'c' },
        { id: 'bd', sourceNodeId: 'b', targetNodeId: 'd' },
        { id: 'cd', sourceNodeId: 'c', targetNodeId: 'd' },
        { id: 'ad', sourceNodeId: 'a', targetNodeId: 'd' },
      ],
    )

    expect(graph.findRedundantEdgeIds()).toEqual(new Set(['ad']))
  })
})

describe('Graph task completion', () => {
  const buildTaskGraph = (): Graph => new Graph(
    [
      { id: 'a', label: 'A', completed: false },
      { id: 'b', label: 'B', completed: false },
      { id: 'c', label: 'C', completed: false },
      { id: 'd', label: 'D', completed: false },
    ],
    [
      { id: 'ab', sourceNodeId: 'a', targetNodeId: 'b' },
      { id: 'ac', sourceNodeId: 'a', targetNodeId: 'c' },
      { id: 'bd', sourceNodeId: 'b', targetNodeId: 'd' },
      { id: 'cd', sourceNodeId: 'c', targetNodeId: 'd' },
    ],
  )

  it('lists unique direct predecessor ids', () => {
    const graph = new Graph(
      [
        { id: 'a', label: 'A' },
        { id: 'b', label: 'B' },
        { id: 'c', label: 'C' },
      ],
      [
        { id: 'ac', sourceNodeId: 'a', targetNodeId: 'c' },
        { id: 'bc', sourceNodeId: 'b', targetNodeId: 'c' },
        { id: 'ab', sourceNodeId: 'a', targetNodeId: 'b' },
      ],
    )

    expect(graph.getPredecessorIds('c')).toEqual(['a', 'b'])
    expect(graph.getPredecessorIds('a')).toEqual([])
  })

  it('marks a node ready only when every predecessor is complete', () => {
    const graph = buildTaskGraph()

    expect(graph.isNodeReady('a')).toBe(true)
    expect(graph.isNodeReady('b')).toBe(false)

    graph.updateNodeCompleted('a', true)
    expect(graph.isNodeReady('b')).toBe(true)
    expect(graph.isNodeReady('c')).toBe(true)
    expect(graph.isNodeReady('d')).toBe(false)

    graph.updateNodeCompleted('b', true)
    graph.updateNodeCompleted('c', true)
    expect(graph.isNodeReady('d')).toBe(true)

    graph.updateNodeCompleted('c', false)
    expect(graph.isNodeReady('d')).toBe(false)
  })

  it('rejects completion changes for unknown nodes', () => {
    const graph = buildTaskGraph()

    expect(() => graph.updateNodeCompleted('missing', true)).toThrow(/unknown node/)
    expect(() => graph.getPredecessorIds('missing')).toThrow(/unknown node/)
    expect(() => graph.isNodeReady('missing')).toThrow(/unknown node/)
  })

  it('uses the configured defaults for new nodes', () => {
    const graph = new Graph([], [], {
      defaultNodeCompleted: false,
      newNodeLabel: 'New task',
    })

    const first = graph.addNode()
    const second = graph.addNode()

    expect(first.completed).toBe(false)
    expect(first.label).toBe('New task')
    expect(second.label).toBe('New task 2')
  })
})

describe('Graph duplicate edge prevention', () => {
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

  it('detects when an edge already exists', () => {
    const graph = buildGraph()

    expect(graph.wouldCreateDuplicate('a', 'b')).toBe(true)
  })

  it('allows a reverse edge between unrelated nodes', () => {
    const graph = buildGraph()
    // a→b and b→c exist. c→a would be a cycle; but a fresh graph
    // with only a→b allows b←a to be tested without cycles.
    const g2 = new Graph(
      [{ id: 'x', label: 'X' }, { id: 'y', label: 'Y' }],
      [{ id: 'xy', sourceNodeId: 'x', targetNodeId: 'y' }],
    )
    expect(g2.wouldCreateDuplicate('y', 'x')).toBe(false)
    // y→x would form a cycle (x→y exists), so we just verify no duplicate flag
    expect(graph.wouldCreateDuplicate('b', 'a')).toBe(false)
  })

  it('allows a new edge between different nodes', () => {
    const graph = buildGraph()

    expect(graph.wouldCreateDuplicate('a', 'c')).toBe(false)
  })

  it('rejects adding a duplicate edge', () => {
    const graph = buildGraph()

    expect(() => graph.addEdge('a', 'b')).toThrow(/already exists/)
    expect(graph.edges).toHaveLength(2)
  })
})
