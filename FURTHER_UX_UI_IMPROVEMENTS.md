# Further UX/UI Improvements (Playwright Audit)

## Screenshots
- desktop-1920.png, mobile-390.png (in .playwright-mcp? saved to screens/)

## Findings

### 1. Toolbar overflow on mobile landscape
Toolbar is 728px wide in 390px viewport requiring horizontal scroll; buttons tiny. Suggest collapsing secondary actions into overflow menu on narrow widths.

### 2. Disabled buttons lack affordance
Connect/Edit/Delete disabled with no tooltip explaining why. Add `title`/aria-describedby.

### 3. Focus indicators
No visible focus ring on canvas nodes in default theme. Add `:focus-visible` outline.

### 4. Empty state
No guidance when graph empty beyond sample. Add empty-state illustration + "Add your first node".

### 5. Zoom status only announced via status region; no visible zoom control feedback beyond buttons. Consider slider.

### 6. Edge selection has no hover affordance on desktop; widen hit area.

### 7. Context menu not keyboard-triggerable (right-click only). Add Shift+F10 / contextmenu key.

### 8. High contrast mode: verify color contrast of disabled buttons.

### 9. Mobile: long-press 500ms may conflict with text selection; ensure user-select:none on nodes.

### 10. Add undo/redo buttons (currently only keyboard?).

## Recommendation priority
High: focus indicators, disabled tooltips, empty state.
Medium: overflow menu, undo/redo.
Low: slider zoom.
