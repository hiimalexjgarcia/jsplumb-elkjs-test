# Demo

The demo is a small task-management app. Each node is a task; checking a task's
checkbox marks it complete and unlocks the tasks that depend on it. Tasks whose
predecessors are still incomplete are dimmed and their checkboxes are disabled.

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
