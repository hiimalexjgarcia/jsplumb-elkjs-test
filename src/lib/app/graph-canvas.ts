import type { Graph, GraphNode, GraphPosition } from '../graph/graph'
import { layoutGraph } from '../layout/elk-layout'
import type { LayoutDirection, LayoutAlgorithm } from '../layout/elk-layout'
import { GraphConnectionController } from './graph-connection-controller'
import { GraphInteractionController } from './graph-interaction-controller'
import { GraphNodeDragController } from './graph-node-drag-controller'
import { LayoutTransition } from './layout-transition'
import { GraphViewportController } from './graph-viewport-controller'
import { GraphSceneRenderer } from './graph-scene-renderer'

export interface GraphCanvasOptions {
  layoutDirection?: LayoutDirection
  layoutAlgorithm?: LayoutAlgorithm
}

/** Detail for the `graph-rendered` event dispatched on the canvas container. */
export interface GraphRenderedDetail {
  graph: Graph
}

export class GraphCanvas {
  private readonly scene: GraphSceneRenderer
  private readonly interactions: GraphInteractionController
  private readonly dragController: GraphNodeDragController
  private readonly connectionController: GraphConnectionController
  private readonly transition: LayoutTransition
  private readonly viewportController: GraphViewportController
  private renderGeneration = 0
  private mounted = false
  private disposed = false
  private readonly emptyState: HTMLElement | null
  private layoutDirection: LayoutDirection
  private layoutAlgorithm: LayoutAlgorithm

  constructor(
    private readonly container: HTMLDivElement,
    private readonly graph: Graph,
    viewport: HTMLDivElement,
    surface: HTMLDivElement,
    private readonly onStatus: (message: string) => void = () => {},
    private readonly onSelectNode: (nodeId: string) => void = () => {},
    options: GraphCanvasOptions = {},
  ) {
    this.layoutDirection = options.layoutDirection ?? 'DOWN'
    this.layoutAlgorithm = options.layoutAlgorithm ?? 'layered'
    this.scene = new GraphSceneRenderer(container)
    this.viewportController = new GraphViewportController(
      viewport,
      surface,
      container,
      (zoom) => {
        this.onStatus(`Zoom ${Math.round(zoom * 100)}%`)
      },
    )
    this.interactions = new GraphInteractionController(container, graph)
    this.dragController = new GraphNodeDragController(
      container,
      graph,
      {
        getZoom: () => this.viewportController.currentZoom,
        onCommit: (id, position) => this.graph.updateNodePosition(id, position),
        suppressClick: () => this.viewportController.suppressClickOnce(),
      },
    )
    this.connectionController = new GraphConnectionController({
      graph,
      container,
      canvasPointFromClient: (x, y) => this.viewportController.canvasPointFromClient(x, y),
      addConnectedNode: (sourceId, position) => this.addConnectedNode(sourceId, position),
      render: () => {
        this.render().catch(console.error)
      },
      onStatus: (message) => this.onStatus(message),
      onSelectNode: (nodeId) => this.onSelectNode(nodeId),
      suppressClick: () => this.viewportController.suppressClickOnce(),
    })
    this.transition = new LayoutTransition()
    this.emptyState = container.parentElement?.parentElement?.querySelector('#graph-empty-state') ?? null
  }

  mount(): void {
    if (this.disposed) {
      throw new Error('Cannot mount a disposed graph canvas')
    }
    if (this.mounted) {
      return
    }
    this.mounted = true
    this.viewportController.mount()
    this.interactions.mount()
    this.dragController.mount()
    this.connectionController.mount()
    this.render().catch(console.error)
  }

  dispose(): void {
    if (this.disposed) {
      return
    }
    this.disposed = true
    this.renderGeneration += 1
    this.transition.cancel()
    this.viewportController.dispose()
    this.interactions.dispose()
    this.dragController.dispose()
    this.connectionController.dispose()
    this.scene.dispose()
  }

  getNodeElement(id: string): HTMLElementTagNameMap['graph-node'] | undefined {
    return this.scene.getNodeElement(id)
  }

  canvasPointFromClient(clientX: number, clientY: number): GraphPosition | undefined {
    return this.viewportController.canvasPointFromClient(clientX, clientY)
  }

  zoomIn(): void {
    this.viewportController.zoomIn()
  }

  zoomOut(): void {
    this.viewportController.zoomOut()
  }

  fitToScreen(): void {
    this.viewportController.fitToScreen()
  }

  async addConnectedNode(sourceId: string, position: GraphPosition): Promise<GraphNode> {
    if (!this.graph.nodes.some(({ id }) => id === sourceId)) {
      throw new Error(`Cannot create a node for source "${sourceId}"`)
    }

    const node = this.graph.addNode(position)
    await this.render()
    this.graph.addEdge(sourceId, node.id)
    await this.render()
    return node
  }

  setLayoutDirection(direction: LayoutDirection): void {
    this.layoutDirection = direction
    this.render().catch(console.error)
  }

  setLayoutAlgorithm(algorithm: LayoutAlgorithm): void {
    this.layoutAlgorithm = algorithm
    this.render().catch(console.error)
  }

  getLayoutAlgorithm(): LayoutAlgorithm {
    return this.layoutAlgorithm
  }

  getLayoutDirection(): LayoutDirection {
    return this.layoutDirection
  }

  private updateEmptyState(): void {
    if (this.emptyState) {
      this.emptyState.hidden = this.graph.nodes.length > 0
    }
  }

  async render(): Promise<void> {
    const generation = ++this.renderGeneration
    const layout = await layoutGraph(this.graph, { direction: this.layoutDirection, algorithm: this.layoutAlgorithm })
    if (generation !== this.renderGeneration) {
      return
    }

    this.updateEmptyState()

    this.viewportController.setContentSize(layout.width, layout.height)
    this.transition.cancel()
    const startPositions = this.scene.captureStartPositions()
    const startRoutes = this.transition.routes
    this.graph.nodes.forEach(({ id }) => {
      const position = layout.nodes.get(id)
      if (!position) {
        throw new Error(`Missing layout data for node "${id}"`)
      }
      this.graph.updateNodePosition(id, { x: position.x, y: position.y })
    })

    const initialRender = this.scene.sync(this.graph, layout, this.interactions)
    // Node elements are created, removed and relabelled by the scene sync, so
    // announce the completed render for integrations that decorate nodes.
    this.container.dispatchEvent(new CustomEvent<GraphRenderedDetail>('graph-rendered', {
      bubbles: true,
      composed: true,
      detail: { graph: this.graph },
    }))
    const redundantIds = this.graph.findRedundantEdgeIds()
    const edgeSvg = this.scene.edgeSvg

    if (initialRender || !edgeSvg) {
      if (initialRender) {
        this.transition.setRoutes(layout.edges)
      }
      this.scene.markRedundantEdges(redundantIds)
      this.viewportController.fitToScreen()
      return
    }

    this.transition.animate({
      svg: edgeSvg,
      nodeElements: this.scene.nodeElements,
      connectedNodeIds: this.graph.getConnectedNodeIds(),
      edges: this.graph.edges,
      startPositions,
      startRoutes,
      layout,
    })
    this.scene.markRedundantEdges(redundantIds)
    requestAnimationFrame(() => this.scene.markRedundantEdges(redundantIds))
  }
}
