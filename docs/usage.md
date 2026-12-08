# Usage

## Basic editor

```ts
import { Graph, GraphEditor } from 'elkgraph'
import 'elkgraph/styles.css'

const graph = new Graph(
  [
    { id: 'a', label: 'A' },
    { id: 'b', label: 'B' },
  ],
  [{ id: 'ab', sourceNodeId: 'a', targetNodeId: 'b' }],
)

const root = document.querySelector<HTMLElement>('#graph-editor')
if (!root) {
  throw new Error('Graph editor root not found')
}

const editor = new GraphEditor(root, graph)
editor.mount()
```

`GraphEditor` reads the toolbar and canvas elements by id from `root`. Use the markup in [`src/index.html`](../src/index.html) as the reference layout.

## Graph model

```ts
import { Graph } from 'elkgraph'

const graph = new Graph(
  [{ id: 'a', label: 'A', position: { x: 40, y: 40 } }],
  [],
)

const node = graph.addNode({ x: 200, y: 100 })
graph.addEdge('a', node.id)
graph.updateNodeLabel(node.id, 'Renamed')
```

Positions are optional. Isolated nodes keep the position you give them; connected nodes are positioned by the layout engine.

### Task completion

A node with a `completed` value renders a completion checkbox. The demo uses
this to build a task graph, where an edge `A → B` means B depends on A:

```ts
const graph = new Graph(
  [
    { id: 'plan', label: 'Plan project', completed: true },
    { id: 'build', label: 'Build app', completed: false },
  ],
  [{ id: 'plan-build', sourceNodeId: 'plan', targetNodeId: 'build' }],
  { defaultNodeCompleted: false, newNodeLabel: 'New task' },
)

graph.updateNodeCompleted('plan', true)
graph.getPredecessorIds('build') // ['plan']
graph.isNodeReady('build')       // true once every predecessor is complete
```

A task is ready when all of its direct predecessors are complete. When it is
not ready, the renderer dims the node and disables its checkbox. Nodes without a
`completed` value keep rendering as plain nodes without a checkbox.

Invalid operations throw an error:

```ts
try {
  graph.addEdge('a', node.id) // duplicate edge
} catch (error) {
  console.error(error)
}
```

## GraphCanvas (without the editor UI)

`GraphEditor` is a convenience wrapper around `GraphCanvas`. You can mount the canvas directly:

```ts
import { GraphCanvas } from 'elkgraph'

const canvas = new GraphCanvas(
  container,   // #graph-canvas
  graph,
  viewport,    // #graph-viewport
  surface,     // #graph-surface
  (message) => console.log(message), // status callback
  (nodeId) => console.log('selected', nodeId), // node selection callback
  { layoutDirection: 'RIGHT', layoutAlgorithm: 'layered' },
)

canvas.mount()
```

The canvas needs the same viewport/surface wrapper structure as the demo. See [`src/index.html`](../src/index.html).

## Demo persistence

The demo stores the graph in `localStorage` and reloads it on the next visit. See [`src/demo/main.ts`](../src/demo/main.ts).

## Notes

- `elkjs` is a peer dependency.
- Bootstrap CSS is only needed by the demo UI, not by the canvas itself.
- Importing the package registers the `<graph-node>` custom element.
