import Modal from 'bootstrap/js/dist/modal'
import { GraphContextMenu } from '../ui/graph-context-menu'
import { findFreeNodePosition, graphNodeHeight, graphNodeWidth } from '../graph/node-geometry'
import type { Graph, GraphPosition } from '../graph/graph'
import { GraphCanvas } from './graph-canvas'
import { GraphSelectionController } from './graph-selection-controller'

type GraphEditorAction =
  | { type: 'edit-node'; nodeId: string }
  | { type: 'delete-node'; nodeId: string }
  | { type: 'delete-edge'; edgeId: string }
  | { type: 'add-node'; position: GraphPosition }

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
  private readonly connectModeButton: HTMLButtonElement
  private readonly editSelectedButton: HTMLButtonElement
  private readonly deleteSelectedButton: HTMLButtonElement
  private readonly zoomInButton: HTMLButtonElement
  private readonly zoomOutButton: HTMLButtonElement
  private readonly fitGraphButton: HTMLButtonElement
  private readonly actionStatus: HTMLSpanElement
  private readonly graphDump: HTMLPreElement
  private readonly graphModal: Modal
  private readonly contextMenu: GraphContextMenu<GraphEditorAction>
  private readonly canvas: GraphCanvas
  private readonly selection: GraphSelectionController
  private mounted = false
  private listenerController?: AbortController
  private disposed = false
  private longPressTimer?: number
  private longPressStart?: { x: number; y: number }
  private longPressPath: EventTarget[] = []
  private longPressPointerId?: number
  private longPressHandled = false
  private tapMoved = false
  private statusTimer?: number

  private readonly longPressPointerDown = (event: PointerEvent): void => {
    if (event.pointerType !== 'touch') {
      return
    }
    window.clearTimeout(this.longPressTimer)
    // A second touch means a pinch/zoom gesture, not a long-press.
    if (this.longPressStart) {
      this.cancelLongPress()
      return
    }
    this.longPressHandled = false
    this.tapMoved = false
    this.longPressPointerId = event.pointerId
    this.longPressStart = { x: event.clientX, y: event.clientY }
    this.longPressPath = event.composedPath()
    this.longPressTimer = window.setTimeout(() => {
      this.longPressTimer = undefined
      if (!this.longPressStart || this.longPressPath.some((target) => target instanceof HTMLInputElement)) {
        return
      }
      this.longPressHandled = true
      this.showContextMenuAt(this.longPressPath, this.longPressStart.x, this.longPressStart.y)
    }, 500)
  }

  private readonly longPressPointerMove = (event: PointerEvent): void => {
    if (this.longPressTimer === undefined || !this.longPressStart) {
      return
    }
    if (event.pointerId !== this.longPressPointerId) {
      this.cancelLongPress()
      return
    }
    const moved = Math.hypot(
      event.clientX - this.longPressStart.x,
      event.clientY - this.longPressStart.y,
    ) > 10
    if (moved) {
      this.tapMoved = true
      this.cancelLongPress()
    }
  }

  private readonly longPressPointerUp = (event: PointerEvent): void => {
    if (event.pointerId !== this.longPressPointerId) {
      return
    }
    const handled = this.longPressHandled
    const moved = this.tapMoved
    const start = this.longPressStart
    this.cancelLongPress()
    // touch-action:none suppresses synthesized click events, so drive
    // selection/connect from pointerup for touch taps.
    if (event.pointerType === 'touch' && !handled && !moved && start) {
      this.handleCanvasClick(event)
    }
  }

  private readonly longPressPointerCancel = (event: PointerEvent): void => {
    if (event.pointerId === this.longPressPointerId) {
      this.cancelLongPress()
    }
  }

  constructor(
    root: HTMLElement,
    private readonly graph: Graph,
  ) {
    this.container = requireElement(root, '#graph-canvas')
    this.viewport = requireElement(root, '#graph-viewport')
    this.addNodeButton = requireElement(root, '#add-node')
    this.showGraphButton = requireElement(root, '#show-graph')
    this.connectModeButton = requireElement(root, '#connect-mode')
    this.editSelectedButton = requireElement(root, '#edit-selected')
    this.deleteSelectedButton = requireElement(root, '#delete-selected')
    this.zoomInButton = requireElement(root, '#zoom-in')
    this.zoomOutButton = requireElement(root, '#zoom-out')
    this.fitGraphButton = requireElement(root, '#fit-graph')
    this.actionStatus = requireElement(root, '#graph-action-status')
    this.graphDump = requireElement(root, '#graph-dump')
    this.graphModal = Modal.getOrCreateInstance(requireElement(root, '#graph-modal'))
    this.canvas = new GraphCanvas(
      this.container,
      graph,
      requireElement(root, '#graph-viewport'),
      requireElement(root, '#graph-surface'),
      (message) => this.setStatus(message),
      (nodeId) => this.selection.selectNode(nodeId),
    )
    this.selection = new GraphSelectionController(
      this.container,
      graph,
      this.canvas,
      this.connectModeButton,
      this.editSelectedButton,
      this.deleteSelectedButton,
      this.actionStatus,
    )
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
    this.viewport.addEventListener('pointerdown', this.longPressPointerDown, { capture: true, signal: listeners.signal })
    // The viewport captures the pointer during pan/pinch, so listen for
    // move/up/cancel at the document level to still cancel the long-press.
    document.addEventListener('pointermove', this.longPressPointerMove, { capture: true, signal: listeners.signal })
    document.addEventListener('pointerup', this.longPressPointerUp, { capture: true, signal: listeners.signal })
    document.addEventListener('pointercancel', this.longPressPointerCancel, { capture: true, signal: listeners.signal })
    this.viewport.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') {
        return
      }

      const path = event.composedPath()
      if (path.some((target) => target instanceof HTMLInputElement)) {
        return
      }

      const node = this.nodeFromPath(path)
      if (node) {
        event.preventDefault()
        this.showNodeContextMenu(node, 0, 0)
        return
      }

      const edge = this.edgeFromPath(path)
      if (edge) {
        event.preventDefault()
        this.showEdgeContextMenu(edge, 0, 0)
      }
    }, { signal: listeners.signal })

    this.addNodeButton.addEventListener('click', () => this.addNode(), { signal: listeners.signal })

    this.connectModeButton.addEventListener('click', () => {
      this.selection.toggleConnectMode()
    }, { signal: listeners.signal })
    this.editSelectedButton.addEventListener('click', () => this.selection.editSelection(), { signal: listeners.signal })
    this.deleteSelectedButton.addEventListener('click', () => {
      this.selection.deleteSelection()
      this.addNodeButton.focus()
    }, { signal: listeners.signal })
    this.zoomInButton.addEventListener('click', () => this.canvas.zoomIn(), { signal: listeners.signal })
    this.zoomOutButton.addEventListener('click', () => this.canvas.zoomOut(), { signal: listeners.signal })
    this.fitGraphButton.addEventListener('click', () => {
      this.canvas.fitToScreen()
    }, { signal: listeners.signal })

    this.showGraphButton.addEventListener('click', () => this.showGraph(), { signal: listeners.signal })

    document.addEventListener('keydown', (event) => this.handleGlobalKeydown(event), { signal: listeners.signal })

    this.canvas.mount()
  }

  private addNode(): void {
    const occupied = this.graph.nodes.flatMap(({ position }) => position ? [position] : [])
    this.graph.addNode(findFreeNodePosition(occupied, this.container.clientWidth))
    this.canvas.render().catch(console.error)
  }

  private showGraph(): void {
    this.graphDump.textContent = JSON.stringify(this.graph, null, 2)
    this.graphModal.show()
  }

  private handleGlobalKeydown(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) {
      return
    }

    // Ignore when typing in a field. composedPath() pierces shadow DOM, so
    // the edit <input> inside a graph-node is detected (event.target would be
    // retargeted to the host).
    const path = event.composedPath()
    if (path.some((entry) => entry instanceof HTMLInputElement
      || entry instanceof HTMLTextAreaElement
      || (entry instanceof HTMLElement && entry.isContentEditable))) {
      return
    }

    // Do not hijack keys while the modal or context menu is open; they own
    // their own keyboard handling (Escape, arrows, etc.).
    if (document.querySelector('#graph-modal.show')
      || document.querySelector('.dropdown-menu[role="menu"]:not([hidden])')) {
      return
    }

    switch (event.key) {
      case 'n':
      case 'N':
        event.preventDefault()
        this.addNode()
        break
      case 'Delete':
      case 'Backspace':
        event.preventDefault()
        this.selection.deleteSelection()
        this.addNodeButton.focus()
        break
      case 'e':
      case 'E':
        event.preventDefault()
        this.selection.editSelection()
        break
      case 'c':
      case 'C':
        event.preventDefault()
        this.selection.toggleConnectMode()
        break
      case 'f':
      case 'F':
        event.preventDefault()
        this.canvas.fitToScreen()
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
        this.selection.clear()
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
      panel.hidden = !panel.hidden
    }
  }

  dispose(): void {
    if (this.disposed) {
      return
    }
    this.disposed = true
    window.clearTimeout(this.longPressTimer)
    this.longPressTimer = undefined
    window.clearTimeout(this.statusTimer)
    this.statusTimer = undefined
    this.listenerController?.abort()
    this.contextMenu.dispose()
    this.canvas.dispose()
  }

  private showContextMenu(event: MouseEvent): void {
    if (this.longPressHandled) {
      event.preventDefault()
      return
    }

    event.preventDefault()
    this.showContextMenuAt(event.composedPath(), event.clientX, event.clientY)
  }

  private showContextMenuAt(path: EventTarget[], x: number, y: number): void {
    const edge = this.edgeFromPath(path)
    const node = this.nodeFromPath(path) ?? this.nodeAtPoint(x, y)

    if (node) {
      this.showNodeContextMenu(node, x, y)
    } else if (edge?.dataset.edgeId) {
      this.showEdgeContextMenu(edge, x, y)
    } else {
      const point = this.canvas.canvasPointFromClient(x, y)
      if (!point) {
        return
      }
      const position = {
        x: Math.max(0, point.x - graphNodeWidth / 2),
        y: Math.max(0, point.y - graphNodeHeight / 2),
      }
      this.contextMenu.show([
        { label: 'Add node', action: { type: 'add-node', position } },
      ], x, y, this.addNodeButton)
    }
  }

  private cancelLongPress(): void {
    window.clearTimeout(this.longPressTimer)
    this.longPressTimer = undefined
    this.longPressStart = undefined
    this.longPressPointerId = undefined
  }

  private setStatus(message: string): void {
    this.actionStatus.textContent = message
    window.clearTimeout(this.statusTimer)
    this.statusTimer = undefined
    // Zoom feedback is transient: clear it after a short delay so it does not
    // linger and mask the latest action status. Only clear if the zoom message
    // is still the current status (a newer action may have replaced it).
    if (message.startsWith('Zoom ')) {
      this.statusTimer = window.setTimeout(() => {
        this.statusTimer = undefined
        if (this.actionStatus.textContent === message) {
          this.actionStatus.textContent = ''
        }
      }, 1500)
    }
  }

  private showNodeContextMenu(node: HTMLElementTagNameMap['graph-node'], x: number, y: number): void {
    this.selection.selectNode(node.id)
    const bounds = node.getBoundingClientRect()
    this.contextMenu.show([
      { label: 'Edit label', action: { type: 'edit-node', nodeId: node.id } },
      { label: 'Delete node', action: { type: 'delete-node', nodeId: node.id } },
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
      { label: 'Delete edge', action: { type: 'delete-edge', edgeId } },
    ], x || bounds.left, y || bounds.bottom, edge)
  }

  private handleContextAction(action: GraphEditorAction): void {
    switch (action.type) {
      case 'edit-node':
        this.canvas.getNodeElement(action.nodeId)?.editLabel()
        break
      case 'delete-node':
        this.selection.deleteNode(action.nodeId)
        this.addNodeButton.focus()
        break
      case 'delete-edge':
        this.selection.deleteEdge(action.edgeId)
        this.addNodeButton.focus()
        break
      case 'add-node':
        this.graph.addNode(action.position)
        this.addNodeButton.focus()
        this.canvas.render().catch(console.error)
        break
    }
  }

  private handleCanvasClick(event: MouseEvent): void {
    const path = event.composedPath()
    const node = this.nodeFromPath(path) ?? this.nodeAtPoint(event.clientX, event.clientY)
    const edge = this.edgeFromPath(path)
    this.selection.handleCanvasClick(event, node, edge)
  }

  private nodeFromPath(path: EventTarget[]): HTMLElementTagNameMap['graph-node'] | undefined {
    return path.find(
      (target): target is HTMLElementTagNameMap['graph-node'] =>
        target instanceof HTMLElement && target.localName === 'graph-node',
    )
  }

  private edgeFromPath(path: EventTarget[]): SVGPathElement | undefined {
    return path.find(
      (target): target is SVGPathElement =>
        target instanceof SVGPathElement && target.dataset.edgeId !== undefined,
    )
  }

  private nodeAtPoint(x: number, y: number): HTMLElementTagNameMap['graph-node'] | undefined {
    return Array.from(this.container.querySelectorAll<HTMLElementTagNameMap['graph-node']>('graph-node'))
      .find((node) => {
        const bounds = node.getBoundingClientRect()
        return x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom
      })
  }
}
