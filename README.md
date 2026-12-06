# graph-layout

![Demo screenshot](docs/screenshot.png)

Reusable TypeScript library for rendering and interacting with graph layouts (ELK-based layouts; edge connection management and rendering inspired by jsPlumb).

## Install

```bash
npm install graph-layout elkjs
```

## Usage

```ts
import { Graph, GraphEditor } from 'graph-layout'
import 'graph-layout/styles.css'

const graph = new Graph(nodes, edges)
const root = document.querySelector('#graph-editor')!
const editor = new GraphEditor(root, graph)
editor.mount()
```

## Docs

See `docs/` for refactor plan, UX/UI audit findings, and accessibility improvements.

## Build

```bash
npm run build
npm test
```

## Documentation

- `docs/architecture.md` - library architecture
- `docs/usage.md` - usage examples
- `docs/demo.md` - running the demo
- `docs/refactor_plan.md` - refactor plan
