# Demo

The demo is a small task-management app. Each node is a task; checking a task's
checkbox marks it complete and unlocks the tasks that depend on it. Tasks whose
predecessors are still incomplete are dimmed and their checkboxes are disabled.
Hovering a task shows its full label as a tooltip, which helps when long labels
are clipped by the node's fixed size. On touch devices, tapping a clipped label
opens a details card with the full text, its status, and an edit action. When the
graph is empty, the canvas offers an “Add your first task” button.

Tasks and dependencies support multi-level undo/redo (including task completion toggles) and copy/cut/paste/duplicate via keyboard shortcuts (`Ctrl/Cmd+C`, `X`, `V`, `D`, `Z`, `Shift+Z`) or context menus (right-click on desktop, long-press on touch). On touch and mobile devices, tapping a task or edge also opens a bottom action bar with undo, redo, edit, copy, cut, paste, and delete. Changes are saved automatically to `localStorage`.

The task layer is intentionally demo-only. It subclasses `Graph` and decorates
the library's `<graph-node>` elements from `src/demo`, so the shipped library
stays a generic graph editor.

Run the demo app:

```bash
npm install
npm run dev
```

Open http://localhost:5173.

Build production:

```bash
npm run build:demo
npm run preview
```

![Demo screenshot](screenshot.png)
