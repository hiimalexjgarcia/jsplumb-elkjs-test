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

`GraphEditor` reads the toolbar and canvas elements by id from `root`. Use the markup in [`src/index.html`](../src/index.html) as the reference layout. If present, the optional `#layout-direction-icon` and `#layout-algorithm-icon` elements get a `bi-*` class that matches the current layout selection. The shortcuts panel opens by default on pointer devices, stays closed on narrow or touch-first devices, and can always be toggled from the toolbar. On touch-first devices it also lists the touch gestures. An optional `#empty-add-node` button adds the first node directly, so an empty-state card can offer a primary action.

Fit-to-screen keeps at least `0.9` zoom on touch-first devices so node labels stay legible; when the graph is larger than the viewport it is pannable and pinch-zoomable below that point.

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

## Reacting to renders

The canvas dispatches a bubbling `graph-rendered` event on its container after each completed render, once the node elements exist:

```ts
container.addEventListener('graph-rendered', () => {
  container.querySelectorAll('graph-node').forEach((node) => {
    // Decorate or inspect the rendered node here.
  })
})
```

Interactive light-DOM children inside a node (inputs, buttons, links, selects and contenteditable elements) handle their own activation without starting the label editor. Add `data-graph-edit="ignore"` to another element to opt it out of label editing too.

Node neighbour queries are available on the model:

```ts
graph.getNode('build')                 // node or undefined
graph.getIncomingEdges('build')        // edges whose target is the node
graph.getOutgoingEdges('build')        // edges whose source is the node
graph.getPredecessorIds('build')       // ['plan']
graph.getSuccessorIds('build')         // direct successors
```

## Demo persistence

The demo stores the graph in `localStorage` and reloads it on the next visit. See [`src/demo/main.ts`](../src/demo/main.ts).

## Notes

- `elkjs` is a peer dependency.
- Bootstrap CSS is only needed by the demo UI, not by the canvas itself.
- Importing the package registers the `<graph-node>` custom element.
