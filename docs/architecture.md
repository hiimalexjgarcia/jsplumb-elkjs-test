# Architecture

## Layers
- `lib/graph`: core graph model (`Graph`, nodes, edges, positions, geometry)
- `lib/layout`: ELK layout integration (`layoutGraph`)
- `lib/rendering`: SVG edge rendering, intersections, route interpolation
- `lib/app`: controllers (canvas, editor, interactions, drag, connection, viewport, selection)
- `lib/ui`: custom elements (graph-node) and context menu
- `demo`: app entry, sample graph, styles

## Data flow
1. `Graph` holds nodes/edges.
2. `GraphCanvas` orchestrates scene rendering, layout transitions, viewport, interactions.
3. `GraphSceneRenderer` renders node elements and edges.
4. Controllers handle drag, connection, selection, viewport.

## Extension points
- Custom node rendering via `graph-node` element
- Layout direction via `GraphCanvasOptions.layoutDirection`
- Event callbacks: `onStatus`, `onSelectNode`

## Packaging
- Entry: `src/index.ts`
- Styles: `src/scss` (ship as separate CSS)
- Build: `tsc` declarations + Vite library mode
