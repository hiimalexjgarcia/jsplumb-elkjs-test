import Modal from 'bootstrap/js/dist/modal'
import { GraphContextMenu } from '../ui/graph-context-menu'
import { nodePositionFromCenter } from '../graph/node-geometry'
import type { Graph, GraphPosition } from '../graph/graph'
import type { LayoutAlgorithm, LayoutDirection } from '../layout/elk-layout'
import { GraphCanvas } from './graph-canvas'
import { GraphSelectionController, type UndoAction } from './graph-selection-controller'
import { LongPressDetector } from './long-press-detector'
import { edgeFromPath, isEditablePath, nodeFromPath, nodeFromPathOrPoint } from './graph-dom'

/** How long the transient "Zoom N%" status stays before it is cleared. */
const zoomStatusDurationMs = 1500
const actionStatusDurationMs = 2200

const layoutDirectionIcons: Record<LayoutDirection, string> = {
  DOWN: 'bi-arrow-down',
  RIGHT: 'bi-arrow-right',
  UP: 'bi-arrow-up',
  LEFT: 'bi-arrow-left',
}

const layoutAlgorithmIcons: Record<LayoutAlgorithm, string> = {
  layered: 'bi-layers',
  stress: 'bi-bounding-box-circles',
  force: 'bi-magnet',
  radial: 'bi-bullseye',
  mrtree: 'bi-tree',
  box: 'bi-grid-3x3-gap',
}

type GraphEditorAction =
  | { type: 'edit-node'; nodeId: string }
  | { type: 'delete-node'; nodeId: string }
  | { type: 'delete-edge'; edgeId: string }
  | { type: 'insert-node'; edgeId: string }
  | { type: 'add-node'; position: GraphPosition }
  | { type: 'connect-node'; nodeId: string }

function requireElement<T extends Element>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector)
  if (!element) {
    throw new Error(`Required graph editor element not found: ${selector}`)
  }
  return element
}

export class GraphEditor {
  private readonly container: HTMLDivElement
  private readonly viewport: HTMLDivElement
  private readonly addNodeButton: HTMLButtonElement
  private readonly showGraphButton: HTMLButtonElement
  private readonly toggleShortcutsButton: HTMLButtonElement
  private readonly closeShortcutsButton: HTMLButtonElement | null
  private readonly layoutDirectionSelect: HTMLSelectElement
  private readonly layoutAlgorithmSelect: HTMLSelectElement
  private readonly layoutDirectionIcon: HTMLElement | null
  private readonly layoutAlgorithmIcon: HTMLElement | null
  private readonly connectModeButton: HTMLButtonElement
  private readonly editSelectedButton: HTMLButtonElement
  private readonly deleteSelectedButton: HTMLButtonElement
  private readonly insertSelectedButton: HTMLButtonElement
  private readonly zoomInButton: HTMLButtonElement
  private readonly zoomOutButton: HTMLButtonElement
  private readonly fitGraphButton: HTMLButtonElement
  private readonly actionStatus: HTMLSpanElement
  private readonly selectionStatus: HTMLSpanElement | null
  private readonly undoButton: HTMLButtonElement | null
  private readonly emptyAddButton: HTMLButtonElement | null
  private readonly graphDump: HTMLPreElement
  private readonly graphModal: Modal
  private readonly contextMenu: GraphContextMenu<GraphEditorAction>
  private readonly canvas: GraphCanvas
  private readonly selection: GraphSelectionController
  private mounted = false
  private pendingAddNode = false
  private listenerController?: AbortController
  private disposed = false
  private statusTimer?: number
  private lastUndo?: UndoAction
  /** Touch-first devices get tap/long-press wording instead of mouse/keyboard hints. */
  private readonly coarsePointer = window.matchMedia('(hover: none), (pointer: coarse)').matches
  private readonly longPress = new LongPressDetector({
    onLongPress: (path, x, y) => this.showContextMenuAt(path, x, y),
    onTap: (event) => this.handleCanvasClick(event),
  })

  constructor(
    root: HTMLElement,
    private readonly graph: Graph,
  ) {
    this.container = requireElement(root, '#graph-canvas')
    this.viewport = requireElement(root, '#graph-viewport')
    this.addNodeButton = requireElement(root, '#add-node')
    this.showGraphButton = requireElement(root, '#show-graph')
    this.toggleShortcutsButton = requireElement(root, '#toggle-shortcuts')
    this.closeShortcutsButton = root.querySelector('#close-shortcuts')
    this.layoutDirectionSelect = requireElement(root, '#layout-direction')
    this.layoutAlgorithmSelect = requireElement(root, '#layout-algorithm')
    this.layoutDirectionIcon = root.querySelector('#layout-direction-icon')
    this.layoutAlgorithmIcon = root.querySelector('#layout-algorithm-icon')
    this.connectModeButton = requireElement(root, '#connect-mode')
    this.editSelectedButton = requireElement(root, '#edit-selected')
    this.deleteSelectedButton = requireElement(root, '#delete-selected')
    this.insertSelectedButton = requireElement(root, '#insert-node-selected')
    this.zoomInButton = requireElement(root, '#zoom-in')
    this.zoomOutButton = requireElement(root, '#zoom-out')
    this.fitGraphButton = requireElement(root, '#fit-graph')
    this.actionStatus = requireElement(root, '#graph-action-status')
    this.selectionStatus = root.querySelector('#graph-selection-status')
    this.undoButton = root.querySelector('#undo-last')
    this.emptyAddButton = root.querySelector('#empty-add-node')
    this.graphDump = requireElement(root, '#graph-dump')
    this.graphModal = Modal.getOrCreateInstance(requireElement(root, '#graph-modal'))
    const copyButton = root.querySelector<HTMLButtonElement>('#copy-graph-json')
    copyButton?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(this.graphDump.textContent ?? '')
        this.setStatus('Graph JSON copied.', { transient: true })
      } catch {
        this.setStatus('Could not copy graph JSON.', { transient: true })
      }
    })
    this.canvas = new GraphCanvas(
      this.container,
      graph,
      this.viewport,
      requireElement(root, '#graph-surface'),
      (message) => this.setStatus(message),
      (nodeId) => this.selection.selectNode(nodeId),
      {
        layoutDirection: this.layoutDirectionSelect.value as LayoutDirection,
        layoutAlgorithm: this.layoutAlgorithmSelect.value as LayoutAlgorithm,
      },
    )
    this.selection = new GraphSelectionController({
      container: this.container,
      graph,
      canvas: this.canvas,
      buttons: {
        connect: this.connectModeButton,
        edit: this.editSelectedButton,
        delete: this.deleteSelectedButton,
        insert: this.insertSelectedButton,
      },
      onSelectionStatus: (message) => this.setSelectionStatus(message),
      onUndoAction: (action) => {
        this.lastUndo = action
        this.syncUndoButton()
      },
      onStatus: (message, options) => this.setStatus(message, options),
    })
    this.contextMenu = new GraphContextMenu<GraphEditorAction>((action) => this.handleContextAction(action))
  }

  mount(): void {
    if (this.disposed) {
      throw new Error('Cannot mount a disposed graph editor')
    }
    if (this.mounted) {
      return
    }
    this.mounted = true
    const listeners = new AbortController()
    this.listenerController = listeners
    // Bind to the viewport (not the canvas) so taps on empty space — which
    // land on the surface/viewport, outside #graph-canvas — still reach the
    // click/long-press handlers (e.g. Connect-mode "tap empty area").
    this.viewport.addEventListener('contextmenu', (event) => this.showContextMenu(event), { signal: listeners.signal })
    this.viewport.addEventListener('click', (event) => this.handleCanvasClick(event), { signal: listeners.signal })
    this.viewport.addEventListener('dblclick', (event) => {
      const edge = edgeFromPath(event.composedPath())
      if (edge?.dataset.edgeId) {
        this.selection.selectEdge(edge.dataset.edgeId)
        this.selection.insertSelectedEdge()
        this.focusAddNode()
      }
    }, { signal: listeners.signal })
    this.viewport.addEventListener('pointerdown', this.longPress.pointerDown, { capture: true, signal: listeners.signal })
    // The viewport captures the pointer during pan/pinch, so listen for
    // move/up/cancel at the document level to still cancel the long-press.
    document.addEventListener('pointermove', this.longPress.pointerMove, { capture: true, signal: listeners.signal })
    document.addEventListener('pointerup', this.longPress.pointerUp, { capture: true, signal: listeners.signal })
    document.addEventListener('pointercancel', this.longPress.pointerCancel, { capture: true, signal: listeners.signal })
    this.viewport.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') {
        return
      }

      const path = event.composedPath()
      if (isEditablePath(path)) {
        return
      }

      const node = nodeFromPath(path)
      if (node) {
        event.preventDefault()
        this.showNodeContextMenu(node, 0, 0)
        return
      }

      const edge = edgeFromPath(path)
      if (edge) {
        event.preventDefault()
        this.showEdgeContextMenu(edge, 0, 0)
      }
    }, { signal: listeners.signal })

    this.addNodeButton.addEventListener('click', () => this.toggleAddNodePlacement(), { signal: listeners.signal })
    this.emptyAddButton?.addEventListener('click', () => {
      // The empty state is only shown with no nodes, and layout positions the
      // new task, so a nominal position is enough.
      this.placeNode({ x: 0, y: 0 })
    }, { signal: listeners.signal })

    this.connectModeButton.addEventListener('click', () => {
      this.selection.toggleConnectMode()
    }, { signal: listeners.signal })
    this.editSelectedButton.addEventListener('click', () => this.selection.editSelection(), { signal: listeners.signal })
    this.deleteSelectedButton.addEventListener('click', () => {
      this.selection.deleteSelection()
      this.focusAddNode()
    }, { signal: listeners.signal })
    this.insertSelectedButton.addEventListener('click', () => {
      this.selection.insertSelectedEdge()
      this.focusAddNode()
    }, { signal: listeners.signal })
    this.zoomInButton.addEventListener('click', () => this.canvas.zoomIn(), { signal: listeners.signal })
    this.zoomOutButton.addEventListener('click', () => this.canvas.zoomOut(), { signal: listeners.signal })
    this.fitGraphButton.addEventListener('click', () => {
      this.canvas.fitToScreen()
    }, { signal: listeners.signal })
    this.undoButton?.addEventListener('click', () => this.undoLast(), { signal: listeners.signal })

    this.showGraphButton.addEventListener('click', () => this.showGraph(), { signal: listeners.signal })
    this.toggleShortcutsButton.addEventListener('click', () => this.toggleShortcuts(), { signal: listeners.signal })
    this.closeShortcutsButton?.addEventListener('click', () => this.setShortcutsVisible(false), { signal: listeners.signal })
    this.layoutDirectionSelect.addEventListener('change', () => {
      const value = this.layoutDirectionSelect.value as LayoutDirection
      this.canvas.setLayoutDirection(value)
      this.syncLayoutIcons()
      this.setStatus(`Layout: ${value.toLowerCase()}.`, { transient: true })
    }, { signal: listeners.signal })
    this.layoutAlgorithmSelect.addEventListener('change', () => {
      this.canvas.setLayoutAlgorithm(this.layoutAlgorithmSelect.value as LayoutAlgorithm)
      this.syncLayoutIcons()
      this.setStatus(`Algorithm: ${this.layoutAlgorithmSelect.value}.`, { transient: true })
    }, { signal: listeners.signal })

    document.addEventListener('keydown', (event) => this.handleGlobalKeydown(event), { signal: listeners.signal })

    this.canvas.mount()

    const panel = document.getElementById('graph-shortcuts')
    if (panel) {
      const stored = localStorage.getItem('graph-shortcuts-visible')
      const isSmall = window.matchMedia('(max-width: 767px)').matches
      // Touch-first devices should start with the panel closed even when wide
      // (tablets) or when a desktop-sized window persisted it open.
      const isTouchFirst = window.matchMedia('(hover: none), (pointer: coarse)').matches
      const visible = stored === null ? !isSmall && !isTouchFirst : stored === 'true' && !isTouchFirst
      this.setShortcutsVisible(visible)
    }
    this.syncAddNodeButton()
    this.syncLayoutIcons()
    this.syncUndoButton()
  }

  private syncUndoButton(): void {
    if (this.undoButton) {
      this.undoButton.hidden = !this.lastUndo
      this.actionStatus.closest('.graph-status-row')
        ?.classList.toggle('graph-status-row--has-undo', Boolean(this.lastUndo))
    }
  }

  private syncLayoutIcons(): void {
    const direction = this.layoutDirectionSelect.value as LayoutDirection
    const algorithm = this.layoutAlgorithmSelect.value as LayoutAlgorithm
    this.setIconClass(this.layoutDirectionIcon, layoutDirectionIcons[direction] ?? 'bi-arrows-move')
    this.setIconClass(this.layoutAlgorithmIcon, layoutAlgorithmIcons[algorithm] ?? 'bi-diagram-3')
  }

  private setIconClass(icon: HTMLElement | null, iconClass: string): void {
    if (!icon) {
      return
    }
    // Keep any non-icon classes (spacing, sizing) on the element.
    for (const className of [...icon.classList]) {
      if (className.startsWith('bi-')) {
        icon.classList.remove(className)
      }
    }
    icon.classList.add(iconClass)
  }

  private toggleAddNodePlacement(): void {
    if (this.selection.selectionType === 'edge') {
      this.selection.insertSelectedEdge()
      this.setStatus('Node inserted on edge.', { transient: true })
      this.focusAddNode()
      return
    }
    this.pendingAddNode = !this.pendingAddNode
    this.syncAddNodeButton()
    const placingMessage = this.coarsePointer
      ? 'Tap an empty area to place the task. Tap Add again to cancel.'
      : 'Click an empty area to place the node. Press Esc to cancel.'
    this.setStatus(this.pendingAddNode ? placingMessage : 'Node placement canceled.')
    if (!this.pendingAddNode) {
      window.setTimeout(() => {
        if (!this.pendingAddNode && this.actionStatus.textContent === 'Node placement canceled.') {
          this.actionStatus.textContent = ''
        }
      }, actionStatusDurationMs)
    }
  }

  /** Add a node, render it, select it, and prompt for its label. */
  private placeNode(position: GraphPosition): void {
    const node = this.graph.addNode(position)
    this.canvas.render().catch(console.error)
    this.selection.selectNode(node.id)
    this.setStatus('Node added.', { transient: true })
    this.focusAddNode()
    requestAnimationFrame(() => this.canvas.getNodeElement(node.id)?.editLabel())
  }

  private showGraph(): void {
    this.graphDump.textContent = JSON.stringify(this.graph, null, 2)
    this.graphModal.show()
  }

  private handleGlobalKeydown(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.altKey) {
      return
    }

    // Ignore when typing in a field. composedPath() pierces shadow DOM, so
    // the edit <input> inside a graph-node is detected (event.target would be
    // retargeted to the host).
    if (isEditablePath(event.composedPath())) {
      return
    }

    // Do not hijack keys while the modal or context menu is open; they own
    // their own keyboard handling (Escape, arrows, etc.).
    if (document.querySelector('#graph-modal.show')
      || document.querySelector('.dropdown-menu[role="menu"]:not([hidden])')) {
      return
    }

    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && (event.key === 'z' || event.key === 'Z')) {
      event.preventDefault()
      this.undoLast()
      return
    }

    if (event.ctrlKey || event.metaKey) {
      return
    }

    switch (event.key) {
      case 'n':
      case 'N':
        event.preventDefault()
        this.toggleAddNodePlacement()
        break
      case 'Delete':
      case 'Backspace':
        event.preventDefault()
        this.selection.deleteSelection()
        this.focusAddNode()
        break
      case 'e':
      case 'E':
        event.preventDefault()
        this.selection.editSelection()
        break
      case 'c':
      case 'C':
        event.preventDefault()
        if (this.selection.selectionType !== 'node') {
          this.setStatus('Select a node first, then press C to connect.', { transient: true })
          break
        }
        this.selection.toggleConnectMode()
        break
      case 'f':
      case 'F':
        event.preventDefault()
        this.canvas.fitToScreen()
        this.setStatus('Fit graph to view.', { transient: true })
        break
      case '+':
      case '=':
        event.preventDefault()
        this.canvas.zoomIn()
        break
      case '-':
        event.preventDefault()
        this.canvas.zoomOut()
        break
      case 'g':
      case 'G':
        event.preventDefault()
        this.showGraph()
        break
      case 'Escape':
        if (this.pendingAddNode) {
          this.pendingAddNode = false
          this.syncAddNodeButton()
          this.setStatus('Node placement canceled.', { transient: true })
          break
        }
        this.selection.clear()
        this.setStatus('Selection cleared.', { transient: true })
        break
      case '?':
        event.preventDefault()
        this.toggleShortcuts()
        break
      default:
        break
    }
  }

  private toggleShortcuts(): void {
    const panel = document.getElementById('graph-shortcuts')
    if (panel) {
      this.setShortcutsVisible(panel.hidden)
    }
  }

  private setShortcutsVisible(visible: boolean): void {
    const panel = document.getElementById('graph-shortcuts')
    if (!panel) return
    panel.hidden = !visible
    this.toggleShortcutsButton.setAttribute('aria-expanded', String(visible))
    localStorage.setItem('graph-shortcuts-visible', String(visible))
  }

  private syncAddNodeButton(): void {
    this.addNodeButton.classList.toggle('active', this.pendingAddNode)
    this.addNodeButton.setAttribute('aria-pressed', String(this.pendingAddNode))
    this.addNodeButton.title = this.pendingAddNode
      ? this.coarsePointer ? 'Cancel adding a task' : 'Cancel add node (Esc)'
      : this.coarsePointer ? 'Add task' : 'Add node (N)'
  }

  dispose(): void {
    if (this.disposed) {
      return
    }
    this.disposed = true
    this.longPress.dispose()
    window.clearTimeout(this.statusTimer)
    this.statusTimer = undefined
    this.listenerController?.abort()
    this.contextMenu.dispose()
    this.canvas.dispose()
  }

  private showContextMenu(event: MouseEvent): void {
    if (this.longPress.didHandleLongPress) {
      event.preventDefault()
      return
    }

    event.preventDefault()
    this.showContextMenuAt(event.composedPath(), event.clientX, event.clientY)
  }

  private showContextMenuAt(path: EventTarget[], x: number, y: number): void {
    const edge = edgeFromPath(path)
    const node = nodeFromPathOrPoint(path, this.container, x, y)

    if (node) {
      this.showNodeContextMenu(node, x, y)
    } else if (edge?.dataset.edgeId) {
      this.showEdgeContextMenu(edge, x, y)
    } else {
      const point = this.canvas.canvasPointFromClient(x, y)
      if (!point) {
        return
      }
      this.contextMenu.show([
        { label: 'Add node', action: { type: 'add-node', position: nodePositionFromCenter(point) } },
      ], x, y, this.addNodeButton)
    }
  }

  private setStatus(message: string, options: { transient?: boolean } = {}): void {
    this.actionStatus.textContent = message
    window.clearTimeout(this.statusTimer)
    this.statusTimer = undefined
    const transient = options.transient || message.startsWith('Zoom ')
    // Transient feedback clears after a short delay so it does not linger and
    // mask the latest action status. Only clear if the message is still current.
    if (transient && message) {
      this.statusTimer = window.setTimeout(() => {
        this.statusTimer = undefined
        if (this.actionStatus.textContent === message) {
          this.actionStatus.textContent = ''
        }
      }, message.startsWith('Zoom ') ? zoomStatusDurationMs : actionStatusDurationMs)
    }
  }

  private setSelectionStatus(message: string): void {
    if (this.selectionStatus) {
      this.selectionStatus.textContent = message
    }
  }

  private showNodeContextMenu(node: HTMLElementTagNameMap['graph-node'], x: number, y: number): void {
    this.selection.selectNode(node.id)
    const bounds = node.getBoundingClientRect()
    this.contextMenu.show([
      { label: 'Edit label', action: { type: 'edit-node', nodeId: node.id } },
      { label: 'Connect from here', action: { type: 'connect-node', nodeId: node.id } },
      { label: 'Delete node', action: { type: 'delete-node', nodeId: node.id }, destructive: true },
    ], x || bounds.left, y || bounds.bottom, node)
  }

  private showEdgeContextMenu(edge: SVGPathElement, x: number, y: number): void {
    const edgeId = edge.dataset.edgeId
    if (!edgeId) {
      return
    }

    this.selection.selectEdge(edgeId)
    const bounds = edge.getBoundingClientRect()
    this.contextMenu.show([
      { label: 'Insert node', action: { type: 'insert-node', edgeId } },
      { label: 'Delete edge', action: { type: 'delete-edge', edgeId }, destructive: true },
    ], x || bounds.left, y || bounds.bottom, edge)
  }

  private handleContextAction(action: GraphEditorAction): void {
    switch (action.type) {
      case 'edit-node':
        this.canvas.getNodeElement(action.nodeId)?.editLabel()
        break
      case 'connect-node':
        this.selection.selectNode(action.nodeId)
        this.selection.startConnectMode(action.nodeId)
        break
      case 'delete-node':
        this.selection.deleteNode(action.nodeId)
        this.focusAddNode()
        break
      case 'delete-edge':
        this.selection.deleteEdge(action.edgeId)
        this.focusAddNode()
        break
      case 'insert-node': {
        this.selection.insertEdgeById(action.edgeId)
        this.setStatus('Node inserted on edge.', { transient: true })
        this.focusAddNode()
        break
      }
      case 'add-node': {
        this.placeNode(action.position)
        break
      }
    }
  }

  private handleCanvasClick(event: MouseEvent): void {
    const path = event.composedPath()
    const node = nodeFromPathOrPoint(path, this.container, event.clientX, event.clientY)
    const edge = edgeFromPath(path)

    if (this.pendingAddNode) {
      if (!node && !edge) {
        const point = this.canvas.canvasPointFromClient(event.clientX, event.clientY)
        if (point) {
          this.pendingAddNode = false
          this.syncAddNodeButton()
          this.placeNode(nodePositionFromCenter(point))
          return
        }
      }
      // Clicked something else while placing: cancel placement without clearing the
      // clicked target's normal behavior.
      this.pendingAddNode = false
      this.syncAddNodeButton()
      this.setStatus('Node placement canceled.', { transient: true })
    }
    this.selection.handleCanvasClick(event, node, edge)
  }

  private focusAddNode(): void {
    this.addNodeButton.focus()
  }

  undoLast(): void {
    const action = this.lastUndo
    if (!action) {
      this.setStatus('Nothing to undo.', { transient: true })
      return
    }
    this.graph.nodes.splice(0, this.graph.nodes.length, ...action.snapshot.nodes.map((n) => ({ ...n, position: n.position ? { ...n.position } : undefined })))
    this.graph.edges.splice(0, this.graph.edges.length, ...action.snapshot.edges.map((e) => ({ ...e })))
    this.lastUndo = undefined
    this.syncUndoButton()
    this.selection.clear()
    this.canvas.render().catch(console.error)
    this.setStatus(action.message, { transient: true })
  }
}
