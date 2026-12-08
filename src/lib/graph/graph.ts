/** A point in canvas space. */
export interface Point {
  x: number
  y: number
}

/** Alias kept for readability at call sites that deal with graph positions. */
export type GraphPosition = Point

export interface GraphNode {
  id: string
  label: string
  position?: GraphPosition
  /**
   * Completion state for task-style graphs. Nodes without a `completed` value
   * are rendered as plain nodes without a checkbox.
   */
  completed?: boolean
}

export interface GraphEdge {
  id: string
  sourceNodeId: string
  targetNodeId: string
}

export interface GraphOptions {
  /** Completion value assigned to nodes created with `addNode`. */
  defaultNodeCompleted?: boolean
  /** Label prefix for nodes created with `addNode`. Defaults to "New node". */
  newNodeLabel?: string
}

/** In-memory graph model: nodes and directed edges. */
export class Graph {
  constructor(
    readonly nodes: GraphNode[],
    readonly edges: GraphEdge[],
    private readonly options: GraphOptions = {},
  ) {}

  addNode(position?: GraphPosition): GraphNode {
    const label = this.nextNodeLabel()
    const node: GraphNode = { id: crypto.randomUUID(), label }
    if (this.options.defaultNodeCompleted !== undefined) {
      node.completed = this.options.defaultNodeCompleted
    }
    if (position) {
      node.position = position
    }
    this.nodes.push(node)
    return node
  }

  private nextNodeLabel(): string {
    const base = this.options.newNodeLabel ?? 'New node'
    const existing = new Set(this.nodes.map((n) => n.label))
    if (!existing.has(base)) return base
    for (let i = 2; i < 10000; i += 1) {
      const candidate = `${base} ${i}`
      if (!existing.has(candidate)) return candidate
    }
    return `${base} ${crypto.randomUUID().slice(0, 4)}`
  }

  addEdge(sourceNodeId: string, targetNodeId: string): GraphEdge {
    for (const id of [sourceNodeId, targetNodeId]) {
      if (!this.nodes.some((node) => node.id === id)) {
        throw new Error(`Cannot connect unknown node "${id}"`)
      }
    }

    if (this.wouldCreateDuplicate(sourceNodeId, targetNodeId)) {
      throw new Error(`Cannot connect "${sourceNodeId}" to "${targetNodeId}": an edge already exists`)
    }

    if (this.wouldCreateCycle(sourceNodeId, targetNodeId)) {
      throw new Error(`Cannot connect "${sourceNodeId}" to "${targetNodeId}": that would create a cycle`)
    }

    const edge = { id: crypto.randomUUID(), sourceNodeId, targetNodeId }
    this.edges.push(edge)
    return edge
  }

  wouldCreateDuplicate(sourceNodeId: string, targetNodeId: string): boolean {
    return this.edges.some(
      (edge) => edge.sourceNodeId === sourceNodeId && edge.targetNodeId === targetNodeId,
    )
  }

  wouldCreateCycle(sourceNodeId: string, targetNodeId: string): boolean {
    return this.isReachable(targetNodeId, sourceNodeId)
  }

  /**
   * Depth-first search from `startNodeId` to `goalNodeId`, optionally ignoring
   * one edge. Returns true when the goal is reachable (including when start and
   * goal are the same node).
   */
  private isReachable(startNodeId: string, goalNodeId: string, skipEdge?: GraphEdge): boolean {
    if (startNodeId === goalNodeId) {
      return true
    }

    const visited = new Set<string>()
    const stack: string[] = [startNodeId]
    while (stack.length > 0) {
      const current = stack.pop() as string
      if (current === goalNodeId) {
        return true
      }
      if (visited.has(current)) {
        continue
      }
      visited.add(current)
      for (const edge of this.edges) {
        if (edge !== skipEdge && edge.sourceNodeId === current) {
          stack.push(edge.targetNodeId)
        }
      }
    }
    return false
  }

  getConnectedNodeIds(): Set<string> {
    return new Set(
      this.edges.flatMap(({ sourceNodeId, targetNodeId }) => [sourceNodeId, targetNodeId]),
    )
  }

  /**
   * Returns the ids of edges that are redundant: an edge source→target is
   * redundant when the target is still reachable from the source through other
   * edges (i.e. removing it would not change reachability). This is the
   * transitive reduction of the DAG. For example, with C→A, C→B and B→A, the
   * C→A edge is redundant because C→B→A already connects them.
   */
  findRedundantEdgeIds(): Set<string> {
    return new Set(
      this.edges
        .filter((edge) => this.isReachable(edge.sourceNodeId, edge.targetNodeId, edge))
        .map((edge) => edge.id),
    )
  }

  removeNode(id: string): void {
    const nodeIndex = this.nodes.findIndex((node) => node.id === id)
    if (nodeIndex === -1) {
      throw new Error(`Cannot remove unknown node "${id}"`)
    }

    const predecessors = this.edges
      .filter((edge) => edge.targetNodeId === id)
      .map((edge) => edge.sourceNodeId)
    const successors = this.edges
      .filter((edge) => edge.sourceNodeId === id)
      .map((edge) => edge.targetNodeId)

    this.nodes.splice(nodeIndex, 1)
    for (let edgeIndex = this.edges.length - 1; edgeIndex >= 0; edgeIndex -= 1) {
      const edge = this.edges[edgeIndex]
      if (edge.sourceNodeId === id || edge.targetNodeId === id) {
        this.edges.splice(edgeIndex, 1)
      }
    }

    for (const source of predecessors) {
      for (const target of successors) {
        if (source === target) {
          continue
        }
        try {
          this.addEdge(source, target)
        } catch {
          // Ignore duplicate/cycle failures.
        }
      }
    }
  }

  removeEdge(id: string): void {
    const edgeIndex = this.edges.findIndex((edge) => edge.id === id)
    if (edgeIndex === -1) {
      throw new Error(`Cannot remove unknown edge "${id}"`)
    }

    this.edges.splice(edgeIndex, 1)
  }

  updateNodeLabel(id: string, label: string): void {
    const node = this.nodes.find(({ id: nodeId }) => nodeId === id)
    if (!node) {
      throw new Error(`Cannot update label for unknown node "${id}"`)
    }

    node.label = label
  }

  updateNodeCompleted(id: string, completed: boolean): void {
    const node = this.nodes.find(({ id: nodeId }) => nodeId === id)
    if (!node) {
      throw new Error(`Cannot update completion for unknown node "${id}"`)
    }

    node.completed = completed
  }

  /** Ids of the nodes with an edge into `id`, without duplicates. */
  getPredecessorIds(id: string): string[] {
    if (!this.nodes.some(({ id: nodeId }) => nodeId === id)) {
      throw new Error(`Cannot read predecessors for unknown node "${id}"`)
    }

    return Array.from(new Set(
      this.edges
        .filter((edge) => edge.targetNodeId === id)
        .map((edge) => edge.sourceNodeId),
    ))
  }

  /**
   * True when every direct predecessor of `id` is completed. Nodes without
   * predecessors are ready immediately.
   */
  isNodeReady(id: string): boolean {
    const completedIds = new Set(
      this.nodes.filter((node) => node.completed === true).map((node) => node.id),
    )
    return this.getPredecessorIds(id).every((predecessorId) => completedIds.has(predecessorId))
  }

  updateNodePosition(id: string, position: GraphPosition): void {
    const node = this.nodes.find(({ id: nodeId }) => nodeId === id)
    if (!node) {
      throw new Error(`Cannot update position for unknown node "${id}"`)
    }

    node.position = position
  }
}
