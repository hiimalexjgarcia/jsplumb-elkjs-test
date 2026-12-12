import { describe, expect, it } from 'vitest'
import { isNodeCompleted, isTaskReady, TaskGraph } from './task-graph'

function buildTaskGraph(): TaskGraph {
  return new TaskGraph(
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
}

function setCompleted(graph: TaskGraph, id: string, completed: boolean): void {
  const node = graph.nodes.find((candidate) => candidate.id === id)
  if (!node) {
    throw new Error(`Unknown node "${id}"`)
  }
  Object.assign(node, { completed })
}

describe('demo task readiness', () => {
  it('treats tasks without predecessors as ready', () => {
    expect(isTaskReady(buildTaskGraph(), 'a')).toBe(true)
  })

  it('requires every direct predecessor to be complete', () => {
    const graph = buildTaskGraph()

    expect(isTaskReady(graph, 'b')).toBe(false)
    expect(isTaskReady(graph, 'd')).toBe(false)

    setCompleted(graph, 'a', true)
    expect(isTaskReady(graph, 'b')).toBe(true)

    setCompleted(graph, 'b', true)
    expect(isTaskReady(graph, 'd')).toBe(false)

    setCompleted(graph, 'c', true)
    expect(isTaskReady(graph, 'd')).toBe(true)

    setCompleted(graph, 'c', false)
    expect(isTaskReady(graph, 'd')).toBe(false)
  })
})

describe('TaskGraph', () => {
  it('normalizes missing completion flags to incomplete', () => {
    const graph = new TaskGraph(
      [
        { id: 'a', label: 'A' },
        { id: 'b', label: 'B', completed: true },
      ],
      [],
    )

    expect(isNodeCompleted(graph.nodes[0])).toBe(false)
    expect(isNodeCompleted(graph.nodes[1])).toBe(true)
  })

  it('creates incomplete tasks with task-like labels', () => {
    const graph = new TaskGraph([], [])

    const first = graph.addNode()
    const second = graph.addNode()

    expect(first.label).toBe('New task')
    expect(second.label).toBe('New task 2')
    expect(isNodeCompleted(first)).toBe(false)
    expect(isNodeCompleted(second)).toBe(false)
  })
})
