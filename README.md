# jsplumb-elkjs-graph

Reusable TypeScript library for rendering and interacting with graph layouts (ELK + jsPlumb-style edges).

## Install

```bash
npm install jsplumb-elkjs-graph elkjs
```

## Usage

```ts
import { Graph, GraphEditor } from 'jsplumb-elkjs-graph'
import 'jsplumb-elkjs-graph/styles.css'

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
