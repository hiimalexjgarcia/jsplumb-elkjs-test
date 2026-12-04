# UX/UI Audit Findings - Graph Editor
*Playwright-based audit conducted on December 4, 2026*

## Executive Summary

The graph editor demonstrates solid mobile and touch support with 44px minimum touch targets, responsive layout, and proper viewport scaling. However, there are accessibility gaps around keyboard navigation, focus indicators, and semantic markup that should be addressed for WCAG 2.1 AA compliance.

---

## Mobile & Touch (✅ Strong)

### Strengths
- ✅ **Touch targets meet minimum**: All toolbar buttons are 44px height on mobile
- ✅ **Horizontal scrolling toolbar**: 728px content in 390px viewport, prevents wrapping
- ✅ **Edge hit targets enlarged**: Edge paths use 20px stroke-width on mobile (via `@media (pointer: coarse)`)
- ✅ **Endpoints visible on touch**: Endpoints show 50% opacity on coarse pointer devices
- ✅ **Viewport adapts**: Height formula `clamp(320px, calc(100dvh - 8rem), 760px)` works across orientations
- ✅ **Long-press context menu**: 500ms long-press on touch devices opens context menu
- ✅ **Pan and zoom**: Touch gestures properly implemented

### Portrait (390×844)
- Viewport: 716px height
- Toolbar: 44px (scrollable)
- Total: 784px (60px breathing room)

### Landscape (844×390)
- Viewport: 320px (hits minimum)
- Toolbar: 31px (desktop sizing)
- Total: 375px (15px breathing room)

---

## Accessibility Gaps (❌ Needs Improvement)

### 1. **Edges are not keyboard-accessible** ⚠️ Critical
**Issue**: Edge `<path>` elements have `tabindex` missing or implicit. They are focusable in the current implementation but lack:
- Explicit `role` (should be `role="button"` or semantic link)
- `aria-label` describing source→target
- Keyboard activation (Enter/Space should trigger selection)

**Current state**:
```yaml
edgeAriaInfo:
  - edgeId: "e1"
    role: null
    label: null
    tabindex: null  # ← No keyboard access
```

**Recommendation**:
```typescript
// In edge renderer, add:
path.setAttribute('role', 'button');
path.setAttribute('aria-label', `Edge from ${sourceLabel} to ${targetLabel}`);
path.setAttribute('tabindex', '0');
path.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    // Trigger selection
  }
});
```

### 2. **Focus indicators rely on Bootstrap defaults**
**Issue**: Custom focus styles for `graph-node:focus` exist (2px blue outline), but buttons and edges inherit browser/Bootstrap defaults which may be insufficient.

**Current state**:
- `graph-node:focus`: 2px solid #0d6efd outline (✅ good)
- Buttons: Browser default (may be thin or invisible in some browsers)
- Edges: No visible focus indicator

**Recommendation**:
Add explicit focus styles in `_graph-canvas.scss`:
```scss
.graph-toolbar .btn:focus-visible {
    outline: 2px solid #0d6efd;
    outline-offset: 2px;
}

.graph-edges path:focus-visible {
    outline: 2px solid #0d6efd;
    outline-offset: 4px;
    stroke-width: 4px;
}
```

### 3. **Missing semantic structure**
**Issue**:
- Main element has no `aria-label` or `role="application"`
- No skip link to bypass toolbar
- Edge container `.graph-edges` could use `role="group"` with label

**Recommendation**:
```html
<main id="graph-editor" role="application" aria-label="Graph editor workspace">
  <a href="#graph-viewport" class="visually-hidden-focusable">Skip to graph canvas</a>
  <!-- toolbar -->
</main>
```

Add to SVG:
```html
<svg class="graph-edges" role="group" aria-label="Graph connections">
```

### 4. **Nodes have no explicit role**
**Issue**: `graph-node` custom elements have `tabindex="0"` and `aria-label` but no `role` attribute. Screen readers may not announce them semantically.

**Recommendation**:
In `graph-node-element.ts` constructor:
```typescript
this.setAttribute('role', 'button'); // or 'treeitem' if graph is hierarchical
```

---

## Color & Contrast (⚠️ Minor Issues)

### Status Text
- Color: `rgb(108, 117, 125)` (Bootstrap `text-secondary`)
- Background: white
- **Contrast ratio**: ~4.5:1 ✅ Passes AA for normal text

### Dark Mode Support
**Issue**: Application has no dark mode styles. Bootstrap provides dark utilities, but custom CSS (`.graph-viewport` border, node backgrounds) remain light-only.

**Recommendation**: Add dark mode support via CSS custom properties:
```scss
@media (prefers-color-scheme: dark) {
    :root {
        --graph-bg: #1a1a1a;
        --graph-border: #444;
        --node-bg: #2d2d2d;
        --node-border: #555;
    }
    
    .graph-viewport {
        border-color: var(--graph-border);
        background: var(--graph-bg);
    }
    
    // Update graph-node-element.ts shadow styles
}
```

### High Contrast Mode
Tested with `prefers-contrast: more` — no special handling. Consider:
```scss
@media (prefers-contrast: more) {
    .graph-viewport {
        border-width: 2px;
    }
    
    graph-node {
        outline-width: 3px;
    }
    
    .graph-edges path {
        stroke-width: 3px;
    }
}
```

---

## Responsive Layout (✅ Good)

### Desktop (1920×1080)
- Toolbar height: 31px
- Buttons sized correctly (now fixed — was incorrectly 1rem font)
- Status span stable (fixed in latest commit)

### Tablet (768×1024)
- Responsive breakpoint respected
- Touch targets remain 44px minimum

### Observations
- The `@media (max-width: 767px)` breakpoint hides scrollbar (`::-webkit-scrollbar { display: none }`)
- `scrollbar-width: none` for Firefox ✅
- Toolbar `flex-wrap: nowrap` with `overflow-x: auto` works well

---

## Interaction Patterns (✅ Strong)

### Context Menu
- Right-click on desktop ✅
- Long-press (500ms) on touch ✅
- Keyboard shortcut (Enter/Space on focused node/edge) ⚠️ Missing for edges

### Drag and Drop
- Nodes draggable ✅
- Endpoints visible on hover/focus ✅
- Drop to create connected node ✅

### Connect Mode
- Status updates guide user ✅
- Cycle prevention with feedback ✅

---

## Recommendations Priority

### High Priority
1. **Add keyboard access to edges** — Make edges focusable and activatable via keyboard
2. **Add explicit focus indicators** — Ensure all interactive elements have visible :focus-visible styles
3. **Add role="button" to graph-node** — Improve screen reader semantics

### Medium Priority
4. **Add dark mode support** — Use `prefers-color-scheme: dark` media query
5. **Add skip link** — Allow keyboard users to bypass toolbar
6. **Improve edge accessibility labels** — Add descriptive aria-labels showing source→target

### Low Priority
7. **Add high contrast mode support** — Thicker borders and strokes for `prefers-contrast: more`
8. **Consider reduced motion** — Respect `prefers-reduced-motion: reduce` for layout transitions
9. **Add role="application" to main** — Signal to screen readers this is an interactive app

---

## Testing Matrix

| Viewport | Width | Height | Touch Targets | Scrollable | Viewport Height |
|----------|-------|--------|---------------|------------|-----------------|
| Desktop  | 1920  | 1080   | N/A           | No         | 760px (max)     |
| Tablet   | 768   | 1024   | 44px min      | No         | 760px (max)     |
| Mobile P | 390   | 844    | 44px min      | Yes (H)    | 716px           |
| Mobile L | 844   | 390    | 44px min      | No         | 320px (min)     |

**H** = Horizontal toolbar scroll

---

## Screenshots Reference

- `audit/desktop-1920x1080.png` — Desktop layout
- `audit/tablet-768x1024.png` — Tablet portrait
- `audit/mobile-390x844.png` — Mobile portrait (iPhone 14 Pro)
- `audit/mobile-landscape-844x390.png` — Mobile landscape
- `audit/dark-mode.png` — Dark mode (no custom styles)
- `audit/high-contrast.png` — High contrast mode (no custom styles)

---

## Conclusion

The graph editor's mobile and touch UX is production-ready with proper touch targets, responsive layout, and gesture support. The main gaps are around keyboard navigation and semantic accessibility, particularly for edges. Implementing the high-priority recommendations would bring the app to WCAG 2.1 AA compliance for keyboard access and screen reader support.
