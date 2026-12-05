import type { Graph } from '../graph/graph'
import { isEditablePath, nodeFromPath } from './graph-dom'

/**
 * Node-level interaction wiring: focus management and label edits.
 *
 * Connection endpoints used to be drawn and dragged by jsPlumb; they are now
 * plain CSS dots (see `graph-connection-controller`). The toolkit-facing
 * methods below remain as no-ops so the scene renderer and canvas keep a
 * stable surface until the rest of jsPlumb is removed.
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
    private readonly nodeElements: Map<string, HTMLElementTagNameMap['graph-node']>,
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
  }

  withEventsSuppressed<T>(action: () => T): T {
    return action()
  }

  deleteEveryConnection(): void {}

  unmanageNode(_node: HTMLElement): void {}

  revalidate(_node: HTMLElement): void {}

  setZoom(_zoom: number): void {}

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

    const node = nodeFromPath(path) ?? Array.from(this.nodeElements.values()).find((candidate) => {
      const bounds = candidate.getBoundingClientRect()
      return event.clientX >= bounds.left
        && event.clientX <= bounds.right
        && event.clientY >= bounds.top
        && event.clientY <= bounds.bottom
    })
    if (node) {
      requestAnimationFrame(() => {
        if (node.isConnected && !(node.shadowRoot?.activeElement instanceof HTMLInputElement)) {
          node.focus()
        }
      })
    }
  }
}