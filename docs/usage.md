# Usage

## Basic

```ts
import { Graph, GraphEditor } from 'graph-layout'
import 'graph-layout/styles.css'

const nodes = [
  { id: 'a', label: 'A', position: { x: 0, y: 0 } },
  { id: 'b', label: 'B', position: { x: 200, y: 100 } }
]
const edges = [{ id: 'e1', source: 'a', target: 'b' }]

const graph = new Graph(nodes, edges)
const root = document.querySelector('#graph-editor')!
const editor = new GraphEditor(root, graph)
editor.mount()
```

## Layout direction

```ts
const canvas = new GraphCanvas(container, graph, viewport, surface, onStatus, onSelect, { layoutDirection: 'RIGHT' })
```

## Persistence

Load/save graph JSON via `localStorage` as in `demo/main.ts`.

## Notes
- ELK is a peer dependency.
- Bootstrap CSS is optional for demo UI.
- Edge rendering inspired by jsPlumb.
