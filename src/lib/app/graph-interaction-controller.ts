import type { Graph } from '../graph/graph'
import { isEditablePath, nodeFromPathOrPoint } from './graph-dom'

export interface GraphInteractionCallbacks {
  /** Called after a node interaction mutates the graph model. */
  onGraphChange?: () => void
}

/**
 * Node-level interaction wiring: focus management, label edits and completion.
 *
 * Connection endpoints are plain CSS dots (see `graph-connection-controller`).
 * This controller owns focus, label edits and task completion only.
 */
export class GraphInteractionController {
  private mounted = false
  private disposed = false

  private readonly focusNodePointerDown = (event: PointerEvent): void => {
    if (event.button === 0) {
      this.focusNodeAtEvent(event)
    }
  }
  private readonly focusNodeClick = (event: MouseEvent): void => this.focusNodeAtEvent(event)

  constructor(
    private readonly container: HTMLDivElement,
    private readonly graph: Graph,
    private readonly callbacks: GraphInteractionCallbacks = {},
  ) {}

  mount(): void {
    if (this.disposed) {
      throw new Error('Cannot mount a disposed graph interaction controller')
    }
    if (this.mounted) {
      return
    }
    this.mounted = true
    this.container.addEventListener('pointerdown', this.focusNodePointerDown, true)
    this.container.addEventListener('click', this.focusNodeClick, true)
  }

  attachNode(node: HTMLElementTagNameMap['graph-node'], id: string): void {
    node.addEventListener('label-change', ({ detail }) => {
      this.graph.updateNodeLabel(id, detail.label)
    })
    node.addEventListener('completion-change', ({ detail }) => {
      this.graph.updateNodeCompleted(id, detail.completed)
      this.callbacks.onGraphChange?.()
    })
  }

  dispose(): void {
    if (this.disposed) {
      return
    }
    this.disposed = true
    this.container.removeEventListener('pointerdown', this.focusNodePointerDown, true)
    this.container.removeEventListener('click', this.focusNodeClick, true)
  }

  private focusNodeAtEvent(event: MouseEvent): void {
    const path = event.composedPath()
    if (isEditablePath(path)) {
      return
    }

    const node = nodeFromPathOrPoint(path, this.container, event.clientX, event.clientY)
    if (node) {
      requestAnimationFrame(() => {
        if (node.isConnected && !(node.shadowRoot?.activeElement instanceof HTMLInputElement)) {
          node.focus()
        }
      })
    }
  }
}