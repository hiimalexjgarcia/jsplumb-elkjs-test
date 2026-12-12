import { describe, expect, it } from 'vitest'
import { Graph } from '../graph/graph'
import {
  createFragment,
  GraphClipboard,
  parseClipboardText,
  pasteFragment,
  serializeFragment,
} from './graph-clipboard'

function createGraph(): Graph {
  return new Graph(
    [
      { id: 'a', label: 'A', position: { x: 10, y: 20 } },
      { id: 'b', label: 'B' },
    ],
    [{ id: 'ab', sourceNodeId: 'a', targetNodeId: 'b' }],
  )
}

describe('createFragment', () => {
  it('copies nodes without edges and preserves extra properties', () => {
    const graph = createGraph()
    ;(graph.nodes[0] as { completed?: boolean }).completed = true

    const fragment = createFragment(graph, ['a'], 'copy')

    expect(fragment).toBeDefined()
    expect(fragment?.kind).toBe('copy')
    expect(fragment?.nodes).toHaveLength(1)
    expect(fragment?.nodes[0]).toMatchObject({
      id: 'a',
      label: 'A',
      position: { x: 10, y: 20 },
      completed: true,
    })
    expect(fragment?.edges).toEqual([])
  })

  it('captures internal edges for multi-node copy while ignoring external edges', () => {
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

    const fragment = createFragment(graph, ['a', 'b'], 'copy')!
    expect(fragment.edges).toEqual([{ sourceNodeId: 'a', targetNodeId: 'b' }])

    const result = pasteFragment(graph, fragment)
    expect(result.nodeIds).toHaveLength(2)
    expect(result.skippedEdges).toBe(0)
    expect(graph.edges.some((edge) =>
      edge.sourceNodeId === result.nodeIds[0] && edge.targetNodeId === result.nodeIds[1])).toBe(true)
  })

  it('cuts nodes together with their incident edges', () => {
    const graph = createGraph()

    const fragment = createFragment(graph, ['a'], 'cut')

    expect(fragment?.edges).toEqual([{ sourceNodeId: 'a', targetNodeId: 'b' }])
  })

  it('returns undefined for an empty selection', () => {
    expect(createFragment(createGraph(), ['missing'], 'copy')).toBeUndefined()
  })
})

describe('clipboard serialization', () => {
  it('round-trips a fragment through the versioned envelope', () => {
    const fragment = createFragment(createGraph(), ['a'], 'cut')

    const parsed = parseClipboardText(serializeFragment(fragment!))

    expect(parsed).toEqual(fragment)
  })

  it('rejects unrelated or invalid payloads', () => {
    expect(parseClipboardText('hello')).toBeUndefined()
    expect(parseClipboardText('{}')).toBeUndefined()
    expect(parseClipboardText(JSON.stringify({ elkgraph: 2, fragment: {} }))).toBeUndefined()
    expect(parseClipboardText(JSON.stringify({
      elkgraph: 1,
      fragment: { version: 1, kind: 'copy', nodes: [], edges: [] },
    }))).toBeUndefined()
  })

  it('drops prototype-polluting keys from imported nodes', () => {
    const text = '{"elkgraph":1,"fragment":{"version":1,"kind":"copy","nodes":[{"id":"a","label":"A","__proto__":{"polluted":true},"constructor":"bad"}],"edges":[]}}'

    const fragment = parseClipboardText(text)

    expect(Object.prototype.hasOwnProperty.call(fragment?.nodes[0], '__proto__')).toBe(false)
    expect(Object.prototype.hasOwnProperty.call(fragment?.nodes[0], 'constructor')).toBe(false)
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined()
  })
})

describe('pasteFragment', () => {
  it('creates new IDs, de-duplicates copied labels and keeps properties', () => {
    const graph = createGraph()
    ;(graph.nodes[0] as { completed?: boolean }).completed = true
    const fragment = createFragment(graph, ['a'], 'copy')!

    const result = pasteFragment(graph, fragment)

    expect(result.nodeIds).toHaveLength(1)
    expect(result.nodeIds[0]).not.toBe('a')
    expect(result.skippedEdges).toBe(0)
    const pasted = graph.getNode(result.nodeIds[0])
    expect(pasted?.label).toBe('A (copy)')
    expect((pasted as { completed?: boolean }).completed).toBe(true)
  })

  it('restores cut connections to surviving neighbours', () => {
    const graph = createGraph()
    const fragment = createFragment(graph, ['a'], 'cut')!
    graph.removeNode('a')

    const result = pasteFragment(graph, fragment)

    expect(result.skippedEdges).toBe(0)
    expect(graph.edges).toHaveLength(1)
    expect(graph.edges[0].sourceNodeId).toBe(result.nodeIds[0])
    expect(graph.edges[0].targetNodeId).toBe('b')
  })

  it('de-duplicates a pasted cut label when that label already exists', () => {
    const graph = createGraph()
    const fragment = createFragment(graph, ['a'], 'cut')!

    const result = pasteFragment(graph, fragment)

    expect(graph.getNode(result.nodeIds[0])?.label).toBe('A (copy)')
  })

  it('skips edges with missing endpoints, duplicates or cycles', () => {
    const missing = pasteFragment(createGraph(), {
      version: 1,
      kind: 'cut',
      nodes: [{ id: 'c', label: 'C' }],
      edges: [{ sourceNodeId: 'missing', targetNodeId: 'b' }],
    })
    expect(missing.skippedEdges).toBe(1)

    const duplicate = pasteFragment(createGraph(), {
      version: 1,
      kind: 'cut',
      nodes: [{ id: 'c', label: 'C' }],
      edges: [{ sourceNodeId: 'a', targetNodeId: 'b' }],
    })
    expect(duplicate.skippedEdges).toBe(1)

    const cycle = pasteFragment(createGraph(), {
      version: 1,
      kind: 'cut',
      nodes: [{ id: 'c', label: 'C' }],
      edges: [{ sourceNodeId: 'b', targetNodeId: 'a' }],
    })
    expect(cycle.skippedEdges).toBe(1)
  })
})

describe('GraphClipboard', () => {
  it('mirrors writes to the system clipboard', () => {
    const writes: string[] = []
    const clipboard = new GraphClipboard((text) => {
      writes.push(text)
      return Promise.resolve()
    })

    const fragment = createFragment(createGraph(), ['a'], 'copy')!
    clipboard.write(fragment)

    expect(clipboard.hasContent).toBe(true)
    expect(writes).toHaveLength(1)
    expect(parseClipboardText(writes[0])).toEqual(fragment)
  })

  it('imports our envelope but rejects unrelated text', () => {
    const clipboard = new GraphClipboard(() => Promise.resolve())
    const fragment = createFragment(createGraph(), ['a'], 'copy')!

    expect(clipboard.importText('hello')).toBe(false)
    expect(clipboard.hasContent).toBe(false)

    expect(clipboard.importText(serializeFragment(fragment))).toBe(true)
    expect(clipboard.read()).toEqual(fragment)
  })

  it('returns defensive copies', () => {
    const clipboard = new GraphClipboard(() => Promise.resolve())
    const fragment = createFragment(createGraph(), ['a'], 'copy')!
    clipboard.write(fragment)

    const first = clipboard.read()!
    first.nodes[0].label = 'Changed'

    expect(clipboard.read()?.nodes[0].label).toBe('A')
  })

  it('downgrades a consumed cut fragment to a copy and rejects re-importing the stale cut text', () => {
    const writes: string[] = []
    const clipboard = new GraphClipboard((text) => {
      writes.push(text)
      return Promise.resolve()
    })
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
    const cutFragment = createFragment(graph, ['a', 'b'], 'cut')!
    clipboard.write(cutFragment)
    const originalCutText = writes[0]

    clipboard.consumeCut()

    expect(clipboard.kind).toBe('copy')
    expect(clipboard.read()?.edges).toEqual([{ sourceNodeId: 'a', targetNodeId: 'b' }])
    expect(writes).toHaveLength(2)
    expect(parseClipboardText(writes[1])?.kind).toBe('copy')
    expect(clipboard.importText(originalCutText)).toBe(false)
    expect(clipboard.kind).toBe('copy')

    const freshCopy = createFragment(graph, ['c'], 'copy')!
    expect(clipboard.importText(serializeFragment(freshCopy))).toBe(true)
    expect(clipboard.read()).toEqual(freshCopy)
  })

  it('notifies subscribers when clipboard content changes and respects unsubscribe', () => {
    const clipboard = new GraphClipboard(() => Promise.resolve())
    const graph = createGraph()
    let notifications = 0
    const unsubscribe = clipboard.subscribe(() => {
      notifications += 1
    })

    const cutFragment = createFragment(graph, ['a'], 'cut')!
    clipboard.write(cutFragment)
    clipboard.consumeCut()
    expect(clipboard.importText('unrelated text')).toBe(false)

    const copyFragment = createFragment(graph, ['b'], 'copy')!
    expect(clipboard.importText(serializeFragment(copyFragment))).toBe(true)

    clipboard.clear()
    clipboard.clear()
    expect(notifications).toBe(4)

    unsubscribe()
    clipboard.write(copyFragment)
    expect(notifications).toBe(4)
  })
})
