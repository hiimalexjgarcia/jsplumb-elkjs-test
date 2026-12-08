# Architecture

The library is split into small layers. Each layer depends only on the layers above it in this list.

## Layers

| Layer | Responsibility |
| --- | --- |
| `lib/graph` | In-memory model (`Graph`, nodes, edges), shared `Point`/`GraphPosition` geometry, and node sizing helpers. |
| `lib/layout` | ELK integration. `layoutGraph` converts a `Graph` into positioned nodes and orthogonal edge routes. |
| `lib/rendering` | Pure rendering helpers: SVG edge paths, crossing hops, and route interpolation. |
| `lib/app` | Browser controllers that connect the model to the DOM: canvas, editor, selection, drag, connection and viewport. |
| `lib/ui` | Custom elements (`<graph-node>`) and the context menu. |
| `demo` | Demo entry point, sample graph and page markup. |

## Data flow

1. `Graph` owns the nodes and directed edges. It also enforces the graph rules: no duplicate edges, no cycles, and no unknown nodes.
2. `GraphEditor` wires the page controls to `GraphCanvas` and `GraphSelectionController`.
3. `GraphCanvas.render()` asks `layoutGraph` for positions, then `GraphSceneRenderer.sync()` creates or updates the DOM elements.
4. `LayoutTransition` animates nodes and edge routes between the previous and next layout.
5. Controllers (`GraphNodeDragController`, `GraphConnectionController`, `GraphViewportController`, `GraphInteractionController`) handle pointer input and report back through callbacks.

## Shared helpers

Some behaviour is deliberately centralised so the controllers stay small:

- `Graph.isReachable()` is the single traversal used for cycle detection and redundant-edge detection.
- `connectNodes()` in `lib/app/graph-connection-controller.ts` validates and adds connections. Both click-to-connect and drag-to-connect use it, so their rules and messages stay in sync.
- `nodePositionFromCenter()` in `lib/graph/node-geometry.ts` converts a canvas centre point into a node's top-left position.
- `lib/app/graph-dom.ts` contains the small DOM helpers shared by the controllers (finding nodes/edges on an event path, hit testing, editable-field detection).

## Redundant (transient) connections

A redundant edge is one that is implied by other paths through the graph: if A connects to B and B connects to C, then a direct A→C edge is redundant because C is still reachable from A without it. The library computes a transitive reduction of the DAG and styles these edges differently to show they may be removable without changing reachability.

[`Graph.findRedundantEdgeIds()`](../src/lib/graph/graph.ts) checks every edge `source → target` and marks it redundant when `target` remains reachable from `source` while that edge is ignored. Reachability uses the same depth-first traversal as cycle detection ([`isReachable`](../src/lib/graph/graph.ts)), so both features share one implementation.

For example:

```text
C → A
C → B
B → A
```

Here `C → A` is redundant because `C → B → A` already connects C to A.

When a node is removed, [`Graph.removeNode`](../src/lib/graph/graph.ts) reconnects each predecessor to each successor, adding edges that were previously implied through the removed node. Duplicate or cycle-creating edges are silently skipped.

During each render, [`GraphCanvas.render`](../src/lib/app/graph-canvas.ts) passes the result of `findRedundantEdgeIds()` to [`GraphSceneRenderer.markRedundantEdges`](../src/lib/app/graph-scene-renderer.ts). That toggles the `graph-edge-redundant` class on each edge path:

```ts
path.classList.toggle('graph-edge-redundant', redundantIds.has(path.dataset.edgeId ?? ''))
```

In [`src/scss/_graph-canvas.scss`](../src/scss/_graph-canvas.scss), redundant edges are dashed amber (`#fd7e14`) and switch to blue (`#0d6efd`) when selected. Dark mode uses yellow (`#ffc107`). Coverage lives in [`src/lib/graph/graph.test.ts`](../src/lib/graph/graph.test.ts).

## Task completion

`GraphNode.completed` is optional. When it is present, [`<graph-node>`](../src/lib/ui/graph-node-element.ts) renders a checkbox and [`Graph.isNodeReady()`](../src/lib/graph/graph.ts) determines whether the task can be acted on: it is ready when every direct predecessor (`getPredecessorIds()`) is complete. Tasks without predecessors are ready immediately.

[`GraphSceneRenderer.sync()`](../src/lib/app/graph-scene-renderer.ts) mirrors that state onto each node element:

- `setCompletionState()` shows, checks and enables/disables the checkbox.
- The `graph-node-blocked` class dims tasks whose predecessors are incomplete.
- The `graph-node-complete` class styles finished tasks.

Checking a checkbox emits a composed `completion-change` event. [`GraphInteractionController`](../src/lib/app/graph-interaction-controller.ts) writes the value back to the graph and asks the canvas to re-render, which updates every dependent task in one pass. [`Graph.findRedundantEdgeIds()`](../src/lib/graph/graph.ts) and the task readiness checks share the same edge data, so editing the graph updates both features automatically.

New nodes get their completion state and label prefix from [`GraphOptions`](../src/lib/graph/graph.ts) (`defaultNodeCompleted`, `newNodeLabel`), which the demo sets so added tasks start incomplete.

## Extension points

- Custom node rendering via the `graph-node` custom element.
- Layout direction and algorithm via `GraphCanvasOptions`.
- Status and selection callbacks passed to `GraphCanvas` / `GraphEditor`.

## Packaging

- Entry: `src/index.ts` (also registers the `<graph-node>` element).
- Styles: `src/scss` (shipped as a separate CSS file).
- Build: TypeScript declarations plus Vite library mode.
