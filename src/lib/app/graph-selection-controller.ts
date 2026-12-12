import type { Graph } from '../graph/graph'
import { nodePositionFromCenter } from '../graph/node-geometry'
import type { GraphCanvas } from './graph-canvas'
import { connectNodes } from './graph-connection-controller'
import { createFragment, pasteFragment, type GraphClipboard, type GraphFragment } from './graph-clipboard'
import { isInteractivePath } from './graph-dom'
import type { GraphHistory } from './graph-history'

export type GraphSelection =
  | { type: 'node'; id: string }
  | { type: 'edge'; id: string }

export interface GraphSelectionButtons {
  connect: HTMLButtonElement
  edit: HTMLButtonElement
  delete: HTMLButtonElement
  insert: HTMLButtonElement
}

export interface GraphSelectionControllerOptions {
  container: HTMLDivElement
  graph: Graph
  canvas: GraphCanvas
  buttons: GraphSelectionButtons
  history: GraphHistory
  clipboard: GraphClipboard
  onSelectionChange?: (selection: GraphSelection | undefined) => void
  onSelectionStatus?: (message: string) => void
  onStatus?: (message: string, options?: { transient?: boolean }) => void
}

export class GraphSelectionController {
  private selection?: GraphSelection
  private connectMode = false
  private connectSourceId?: string
  private readonly container: HTMLDivElement
  private readonly graph: Graph
  private readonly canvas: GraphCanvas
  private readonly buttons: GraphSelectionButtons
  private readonly history: GraphHistory
  private readonly clipboard: GraphClipboard
  private readonly onSelectionChange: (selection: GraphSelection | undefined) => void
  private readonly onSelectionStatus: (message: string) => void
  private readonly onStatus: (message: string, options?: { transient?: boolean }) => void

  get selectionType(): GraphSelection['type'] | undefined {
    return this.selection?.type
  }

  get selectedNodeId(): string | undefined {
    return this.selection?.type === 'node' ? this.selection.id : undefined
  }

  get selectedEdgeId(): string | undefined {
    return this.selection?.type === 'edge' ? this.selection.id : undefined
  }

  constructor(options: GraphSelectionControllerOptions) {
    this.container = options.container
    this.graph = options.graph
    this.canvas = options.canvas
    this.buttons = options.buttons
    this.history = options.history
    this.clipboard = options.clipboard
    this.onSelectionChange = options.onSelectionChange ?? (() => {})
    this.onSelectionStatus = options.onSelectionStatus ?? (() => {})
    this.onStatus = options.onStatus ?? (() => {})
  }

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
    this.onStatus('')
  }

  selectEdge(edgeId: string): void {
    this.setSelection({ type: 'edge', id: edgeId })
  }

  toggleConnectMode(): void {
    if (this.connectMode) {
      this.exitConnectMode()
      this.onStatus('Connect mode canceled.')
      return
    }
    if (this.selection?.type !== 'node') {
      this.onStatus('Select a node first to start connecting.')
      return
    }
    this.connectMode = true
    this.connectSourceId = this.selection.id
    this.updateConnectModeStatus()
  }

  startConnectMode(sourceId: string): void {
    this.connectMode = true
    this.connectSourceId = sourceId
    this.updateConnectModeStatus()
  }

  editSelection(): void {
    if (this.selection?.type === 'node') {
      this.canvas.getNodeElement(this.selection.id)?.editLabel()
    } else {
      this.onStatus('Select a node to edit its label.')
    }
  }

  deleteSelection(): void {
    if (!this.selection) {
      this.onStatus('Nothing selected to delete.')
      return
    }

    if (this.selection.type === 'node') {
      this.deleteNode(this.selection.id)
    } else {
      this.deleteEdge(this.selection.id)
    }
  }

  /** Copy the selected node. Edges are intentionally not copied. */
  copySelection(): void {
    const nodeId = this.selectedNodeId
    const node = nodeId ? this.graph.getNode(nodeId) : undefined
    if (!node) {
      this.onStatus('Select a node to copy.')
      return
    }

    const fragment = createFragment(this.graph, [node.id], 'copy')
    if (!fragment) {
      this.onStatus('Nothing to copy.')
      return
    }

    this.clipboard.write(fragment)
    this.onStatus(`Copied "${node.label}".`)
  }

  /** Cut the selected node and its incident edges so paste can restore them. */
  cutSelection(): boolean {
    const nodeId = this.selectedNodeId
    const node = nodeId ? this.graph.getNode(nodeId) : undefined
    if (!node) {
      this.onStatus('Select a node to cut.')
      return false
    }

    const fragment = createFragment(this.graph, [node.id], 'cut')
    if (!fragment) {
      this.onStatus('Nothing to cut.')
      return false
    }

    this.clipboard.write(fragment)
    this.history.record('Cut node', `Node "${node.label}" restored.`, () => {
      this.graph.removeNode(node.id)
    })
    this.clearConnectSource(node.id)
    this.setSelection(undefined)
    this.onStatus(`Cut "${node.label}".`)
    this.render()
    return true
  }

  duplicateSelection(): void {
    const nodeId = this.selectedNodeId
    const node = nodeId ? this.graph.getNode(nodeId) : undefined
    if (!node) {
      this.onStatus('Select a node to duplicate.')
      return
    }

    const fragment = createFragment(this.graph, [node.id], 'copy')
    if (!fragment) {
      this.onStatus('Nothing to duplicate.')
      return
    }

    void this.insertFragment(fragment, 'Duplicate node', 'Duplicated node removed.')
  }

  /** Paste the in-memory clipboard. Edges are restored for cut fragments. */
  async paste(): Promise<void> {
    const fragment = this.clipboard.read()
    if (!fragment) {
      this.onStatus('Nothing to paste.')
      return
    }

    const inserted = await this.insertFragment(
      fragment,
      fragment.kind === 'cut' ? 'Paste cut node' : 'Paste node',
      'Pasted node removed.',
    )
    if (inserted && fragment.kind === 'cut') {
      this.clipboard.consumeCut()
    }
  }

  deleteNode(nodeId: string): void {
    const node = this.graph.nodes.find((n) => n.id === nodeId)
    if (!node) return
    this.history.record('Delete node', `Node "${node.label}" restored.`, () => {
      this.graph.removeNode(nodeId)
    })
    this.clearConnectSource(nodeId)
    this.setSelection(undefined)
    this.onStatus(`Node "${node.label}" deleted.`)
    this.render()
  }

  deleteEdge(edgeId: string): void {
    const edge = this.graph.edges.find((e) => e.id === edgeId)
    if (!edge) return
    this.history.record('Delete edge', 'Edge restored.', () => {
      this.graph.removeEdge(edgeId)
    })
    this.setSelection(undefined)
    this.onStatus('Edge deleted.')
    this.render()
  }

  handleCanvasClick(
    event: MouseEvent,
    node?: HTMLElementTagNameMap['graph-node'],
    edge?: SVGPathElement,
  ): void {
    if (isInteractivePath(event.composedPath())) {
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
      this.onStatus('Tap a node or an empty area to connect.')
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
    this.onStatus('Creating connected node...')
    // GraphCanvas records this as a single history entry (node + edge).
    this.canvas.addConnectedNode(sourceId, nodePositionFromCenter(point)).then((node) => {
      this.exitConnectMode()
      this.selectNode(node.id)
      this.onStatus('Connected.')
    }).catch((error: unknown) => {
      console.error(error)
      this.onStatus('Could not create the connected node.')
    })
  }

  private handleConnectNode(node: HTMLElementTagNameMap['graph-node']): void {
    if (!this.connectSourceId) {
      this.connectSourceId = node.id
      this.selectNode(node.id)
      this.onStatus('Source selected. Tap a target node or empty area.')
      return
    }

    const before = this.history.capture()
    const result = connectNodes(this.graph, this.connectSourceId, node.id)
    if (!result.ok) {
      this.onStatus(result.message)
      return
    }

    this.history.commit('Connect nodes', 'Edge removed.', before)
    this.connectSourceId = undefined
    this.exitConnectMode()
    this.selectNode(node.id)
    this.onStatus('Connected.')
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
    this.buttons.connect.disabled = false
    this.buttons.connect.title = hasNodeSelection ? 'Connect (C)' : 'Select a node, then connect (C)'
    this.buttons.edit.disabled = !hasNodeSelection
    this.buttons.delete.disabled = selection === undefined
    this.buttons.insert.disabled = selection?.type !== 'edge'
    if (selection?.type === 'node') {
      const node = this.graph.nodes.find((n) => n.id === selection.id)
      this.onSelectionStatus(node ? `Selected: ${node.label}` : 'Node selected')
    } else if (selection?.type === 'edge') {
      this.onSelectionStatus('Edge selected')
    } else {
      this.onSelectionStatus('')
    }
    this.onSelectionChange(selection)
  }

  insertSelectedEdge(): void {
    if (this.selection?.type !== 'edge') {
      this.onStatus('Select an edge to insert a node.')
      return
    }
    this.insertEdgeById(this.selection.id)
  }

  insertEdgeById(edgeId: string): void {
    const edge = this.graph.edges.find((e) => e.id === edgeId)
    if (!edge) {
      return
    }

    const before = this.history.capture()
    const node = this.graph.addNode()
    this.graph.removeEdge(edgeId)
    this.graph.addEdge(edge.sourceNodeId, node.id)
    this.graph.addEdge(node.id, edge.targetNodeId)
    this.history.commit('Insert node on edge', 'Inserted node removed.', before)

    this.setSelection(undefined)
    this.onStatus('Node inserted on edge.', { transient: true })
    this.canvas.render().then(() => {
      if (!this.graph.getNode(node.id)) {
        return
      }
      this.selectNode(node.id)
      this.canvas.getNodeElement(node.id)?.editLabel()
    }).catch(console.error)
  }

  private async insertFragment(fragment: GraphFragment, label: string, message: string): Promise<boolean> {
    const before = this.history.capture()
    const result = pasteFragment(this.graph, fragment)
    if (result.nodeIds.length === 0) {
      this.onStatus('Nothing to paste.')
      return false
    }

    this.history.commit(label, message, before)
    const count = result.nodeIds.length
    const nodeWord = count === 1 ? 'node' : 'nodes'
    const edgeWord = result.skippedEdges === 1 ? 'edge' : 'edges'
    this.onStatus(result.skippedEdges > 0
      ? `Pasted ${count} ${nodeWord}; skipped ${result.skippedEdges} ${edgeWord}.`
      : `Pasted ${count} ${nodeWord}.`)

    try {
      await this.canvas.render()
    } catch (error) {
      console.error(error)
      this.onStatus('Pasted the node, but the canvas could not be rendered.')
      return true
    }

    const pastedNodeId = result.nodeIds[0]
    if (!this.graph.getNode(pastedNodeId)) {
      return true
    }
    this.selectNode(pastedNodeId)
    requestAnimationFrame(() => this.canvas.revealNode(pastedNodeId))
    return true
  }

  private updateConnectModeStatus(): void {
    this.buttons.connect.setAttribute('aria-pressed', String(this.connectMode))
    this.buttons.connect.classList.toggle('btn-primary', this.connectMode)
    this.buttons.connect.classList.toggle('btn-outline-primary', !this.connectMode)
    // Expose connect mode on the container so touch layouts can reveal the
    // (otherwise non-interactive) endpoints only while connecting.
    this.container.classList.toggle('graph-connect-mode', this.connectMode)
    this.onStatus(this.connectMode
      ? this.connectSourceId
        ? 'Tap a target node or empty area.'
        : 'Tap a source node to begin connecting.'
      : '')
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
