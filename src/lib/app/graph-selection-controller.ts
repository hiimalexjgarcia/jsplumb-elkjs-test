import type { Graph } from '../graph/graph'
import { graphNodeHeight, graphNodeWidth } from '../graph/node-geometry'
import type { GraphCanvas } from './graph-canvas'
import { isEditablePath } from './graph-dom'

export type GraphSelection =
  | { type: 'node'; id: string }
  | { type: 'edge'; id: string }

export class GraphSelectionController {
  private selection?: GraphSelection
  private connectMode = false
  private connectSourceId?: string

  get selectionType(): GraphSelection['type'] | undefined {
    return this.selection?.type
  }

  constructor(
    private readonly container: HTMLDivElement,
    private readonly graph: Graph,
    private readonly canvas: GraphCanvas,
    private readonly connectModeButton: HTMLButtonElement,
    private readonly editSelectedButton: HTMLButtonElement,
    private readonly deleteSelectedButton: HTMLButtonElement,
    private readonly insertSelectedButton: HTMLButtonElement,
    private readonly actionStatus: HTMLSpanElement,
  ) {}

  selectNode(nodeId: string): void {
    this.setSelection({ type: 'node', id: nodeId })
    // Move focus to the selected node so only one node shows the highlight
    // (:focus and .graph-node-selected share the same outline).
    this.canvas.getNodeElement(nodeId)?.focus()
  }

  clear(): void {
    if (this.connectMode) {
      this.exitConnectMode()
    }
    this.setSelection(undefined)
    this.actionStatus.textContent = ''
  }

  selectEdge(edgeId: string): void {
    this.setSelection({ type: 'edge', id: edgeId })
  }

  toggleConnectMode(): void {
    this.connectMode = !this.connectMode
    this.connectSourceId = this.connectMode && this.selection?.type === 'node'
      ? this.selection.id
      : undefined
    this.updateConnectModeStatus()
  }

  editSelection(): void {
    if (this.selection?.type === 'node') {
      this.canvas.getNodeElement(this.selection.id)?.editLabel()
    }
  }

  deleteSelection(): void {
    if (!this.selection) {
      return
    }

    if (this.selection.type === 'node') {
      this.deleteNode(this.selection.id)
    } else {
      this.deleteEdge(this.selection.id)
    }
  }

  deleteNode(nodeId: string): void {
    this.graph.removeNode(nodeId)
    this.clearConnectSource(nodeId)
    this.setSelection(undefined)
    this.render()
  }

  deleteEdge(edgeId: string): void {
    this.graph.removeEdge(edgeId)
    this.setSelection(undefined)
    this.render()
  }

  handleCanvasClick(
    event: MouseEvent,
    node?: HTMLElementTagNameMap['graph-node'],
    edge?: SVGPathElement,
  ): void {
    if (isEditablePath(event.composedPath())) {
      return
    }

    if (this.connectMode) {
      this.handleConnectModeClick(event, node, edge)
      return
    }

    if (node) {
      this.selectNode(node.id)
    } else if (edge?.dataset.edgeId) {
      this.selectEdge(edge.dataset.edgeId)
    } else {
      this.setSelection(undefined)
    }
  }

  private handleConnectModeClick(
    event: MouseEvent,
    node?: HTMLElementTagNameMap['graph-node'],
    edge?: SVGPathElement,
  ): void {
    if (node) {
      this.handleConnectNode(node)
      return
    }

    if (edge) {
      this.actionStatus.textContent = 'Tap a node or an empty area to connect.'
      return
    }

    if (!this.connectSourceId) {
      return
    }

    const point = this.canvas.canvasPointFromClient(event.clientX, event.clientY)
    if (!point) {
      return
    }

    const sourceId = this.connectSourceId
    this.connectSourceId = undefined
    this.actionStatus.textContent = 'Creating connected node...'
    this.canvas.addConnectedNode(sourceId, {
      x: Math.max(0, point.x - graphNodeWidth / 2),
      y: Math.max(0, point.y - graphNodeHeight / 2),
    }).then((node) => {
      this.exitConnectMode()
      this.selectNode(node.id)
      this.actionStatus.textContent = 'Connected.'
    }).catch((error: unknown) => {
      console.error(error)
      this.actionStatus.textContent = 'Could not create the connected node.'
    })
  }

  private handleConnectNode(node: HTMLElementTagNameMap['graph-node']): void {
    if (!this.connectSourceId) {
      this.connectSourceId = node.id
      this.selectNode(node.id)
      this.actionStatus.textContent = 'Source selected. Tap a target node or empty area.'
      return
    }

    if (this.connectSourceId === node.id) {
      this.actionStatus.textContent = 'Choose a different target node.'
      return
    }

    if (this.graph.wouldCreateCycle(this.connectSourceId, node.id)) {
      this.actionStatus.textContent = 'That connection would create a cycle.'
      return
    }

    if (this.graph.wouldCreateDuplicate(this.connectSourceId, node.id)) {
      this.actionStatus.textContent = 'Those nodes are already connected.'
      return
    }

    this.graph.addEdge(this.connectSourceId, node.id)
    this.connectSourceId = undefined
    this.exitConnectMode()
    this.selectNode(node.id)
    this.actionStatus.textContent = 'Connected.'
    this.render()
  }

  private exitConnectMode(): void {
    this.connectMode = false
    this.connectSourceId = undefined
    this.updateConnectModeStatus()
  }

  private setSelection(selection: GraphSelection | undefined): void {
    this.selection = selection
    this.container.querySelectorAll<HTMLElementTagNameMap['graph-node']>('graph-node')
      .forEach((node) => node.classList.toggle(
        'graph-node-selected',
        selection?.type === 'node' && selection.id === node.id,
      ))
    this.container.querySelectorAll<SVGPathElement>('.graph-edges path[data-edge-id]')
      .forEach((edge) => edge.classList.toggle(
        'graph-edge-selected',
        selection?.type === 'edge' && selection.id === edge.dataset.edgeId,
      ))
    const hasNodeSelection = selection?.type === 'node'
    this.connectModeButton.disabled = !hasNodeSelection
    this.editSelectedButton.disabled = !hasNodeSelection
    this.deleteSelectedButton.disabled = selection === undefined
    this.insertSelectedButton.disabled = selection?.type !== 'edge'
  }

  insertSelectedEdge(): void {
    if (this.selection?.type !== 'edge') {
      return
    }
    const edgeId = this.selection.id
    const edge = this.graph.edges.find((e) => e.id === edgeId)
    if (!edge) {
      return
    }
    const node = this.graph.addNode()
    this.graph.removeEdge(edgeId)
    this.graph.addEdge(edge.sourceNodeId, node.id)
    this.graph.addEdge(node.id, edge.targetNodeId)
    this.setSelection(undefined)
    this.render()
  }

  private updateConnectModeStatus(): void {
    this.connectModeButton.setAttribute('aria-pressed', String(this.connectMode))
    this.connectModeButton.classList.toggle('btn-primary', this.connectMode)
    this.connectModeButton.classList.toggle('btn-outline-primary', !this.connectMode)
    // Expose connect mode on the container so touch layouts can reveal the
    // (otherwise non-interactive) endpoints only while connecting.
    this.container.classList.toggle('graph-connect-mode', this.connectMode)
    this.actionStatus.textContent = this.connectMode
      ? this.connectSourceId
        ? 'Tap a target node or empty area.'
        : 'Tap a source node to begin connecting.'
      : ''
  }

  private clearConnectSource(nodeId: string): void {
    if (this.connectSourceId === nodeId) {
      this.connectSourceId = undefined
    }
  }

  private render(): void {
    this.canvas.render().catch(console.error)
  }
}
