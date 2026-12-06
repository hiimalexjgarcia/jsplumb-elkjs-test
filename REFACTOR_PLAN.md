# Plan: Refactor jsplumb-elkjs-test into a reusable npm library

## Goals
- Publishable package with typed public API
- Decouple app/demo code from reusable library code
- Keep demo app working
- Preserve tests

## Steps

1. **Package metadata** (`package.json`)
   - Rename package, remove `private: true`, add `main`/`module`/`types`/`exports`, add `files`, add `peerDependencies` (elkjs optional), license, author.
   - Add build script producing ESM + d.ts via `tsc`/`vite` library mode or `tsup`.

2. **Source layout**
   - Move reusable code under `src/lib/` (graph, layout, rendering, app controllers, ui elements).
   - Keep demo-only code (sample fixture, `main.ts`, styles) under `src/demo/` or `examples/`.
   - Create `src/index.ts` barrel exporting public API.

3. **Public API surface**
   - Export `Graph`, `GraphNode`, `GraphPosition`, `GraphCanvas`, `GraphEditor`, layout helpers, renderers.
   - Hide internal controllers unless needed; expose via options.

4. **Styles/assets**
   - Ship CSS as separate entry (`./styles.css`) or inject? Prefer separate CSS import documented.
   - Remove hardcoded bootstrap? Keep as peer/dev dep for demo; library should not force bootstrap. Make them optional.

5. **DOM/entry coupling**
   - `GraphCanvas`/`GraphEditor` accept container elements; remove `document.querySelector('#graph-editor')` from library (keep in demo `main.ts`).

6. **Build**
   - Configure Vite library mode or tsup with externals (elkjs, bootstrap optional).
   - Generate `.d.ts`.
   - Output to `dist/`.

7. **Tests**
   - Update import paths; keep vitest config.
   - Add smoke test importing from built package (optional).

8. **Docs**
   - README with install, usage, API, CSS import.
   - Publish workflow (npm).

9. **Versioning/release**
   - Semantic versioning, changelog, `npm publish --access public`.

## Risks
- Bootstrap/global CSS coupling; icon font paths.
- elkjs large dependency; mark optional peer.
- DOM mutation assumptions; ensure SSR-safe (guard `window`).

## First PR
- Restructure folders + barrel + package.json metadata + build config; keep tests green.
