# Transient (redundant) connections

Transient connections are edges that are implied by other paths through the graph: if node A connects to B, and B connects to C, then a direct edge A→C is *redundant* because C is still reachable from A without it. These edges are computed via a transitive reduction of the DAG and styled differently to hint that they may be removable without changing reachability.

## How they are determined

`Graph.findRedundantEdgeIds()` in [src/lib/graph/graph.ts:116](/var/lib/git/hiimalexjgarcia/jsplumb-elkjs-test/src/lib/graph/graph.ts:116) iterates every edge `source → target` and marks it redundant when `target` remains reachable from `source` through other edges alone (reachability computed by DFS in [`hasPath`](/var/lib/git/hiimalexjgarcia/jsplumb-elkjs-test/src/lib/graph/graph.ts:64)).

Example:

```
C → A
C → B
B → A
```

Here `C → A` is redundant because `C → B → A` already connects C to A. Removing `C → A` does not change what is reachable from what.

### Removal edge case

When a node is removed ([`Graph.removeNode`](/var/lib/git/hiimalexjgarcia/jsplumb-elkjs-test/src/lib/graph/graph.ts:146]), the graph attempts to reconnect each predecessor to each successor, adding edges that were previously implied through the removed node. Duplicate or cycle-creating edges are silently skipped.

## How they are displayed

During each render, [`GraphCanvas.render`](/var/lib/git/hiimalexjgarcia/jsplumb-elkjs-test/src/lib/app/graph-canvas.ts:165) calls [`graph.findRedundantEdgeIds()`](/var/lib/git/hiimalexjgarcia/jsplumb-elkjs-test/src/lib/graph/graph.ts:116) and passes the resulting set to [`GraphSceneRenderer.markRedundantEdges`](/var/lib/git/hiimalexjgarcia/jsplumb-elkjs-test/src/lib/app/graph-scene-renderer.ts:20), which toggles the `graph-edge-redundant` CSS class on each edge path whose `data-edge-id` is in the set:

```ts
path.classList.toggle('graph-edge-redundant', redundantIds.has(path.dataset.edgeId ?? ''))
```

### Styling

In [src/scss/_graph-canvas.scss:120](/var/lib/git/hiimalexjgarcia/jsplumb-elkjs-test/src/scss/_graph-canvas.scss:120), redundant edges are rendered dashed in amber:

```scss
path.graph-edge-redundant {
    stroke: #fd7e14;
    stroke-dasharray: 6 4;
}
```

When selected, they switch to blue:

```scss
path.graph-edge-redundant.graph-edge-selected {
    stroke: #0d6efd;
}
```

In dark mode, the amber becomes yellow (`#ffc107`) [src/scss/_graph-canvas.scss:343](/var/lib/git/hiimalexjgarcia/jsplumb-elkjs-test/src/scss/_graph-canvas.scss:343).

## Tests

See [src/lib/graph/graph.test.ts](/var/lib/git/hiimalexjgarcia/jsplumb-elkjs-test/src/lib/graph/graph.test.ts:78) for coverage: a diamond graph where the diagonal edge is redundant, and graphs where no edges are redundant.
