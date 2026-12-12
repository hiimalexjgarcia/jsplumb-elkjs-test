import type { Graph, GraphEdge, GraphNode, GraphPosition } from '../graph/graph'

/** Node payload copied to the clipboard. Extra own properties are preserved. */
export type ClipboardFragmentNode = GraphNode & Record<string, unknown>

/** Edges only need endpoints; new IDs are generated on paste. */
export type ClipboardFragmentEdge = Pick<GraphEdge, 'sourceNodeId' | 'targetNodeId'>

export type ClipboardFragmentKind = 'copy' | 'cut'

export interface GraphFragment {
  version: 1
  kind: ClipboardFragmentKind
  nodes: ClipboardFragmentNode[]
  edges: ClipboardFragmentEdge[]
}

/** Versioned envelope written to the system clipboard. */
export interface ClipboardEnvelope {
  elkgraph: 1
  fragment: GraphFragment
}

export interface PasteResult {
  /** IDs of the newly created nodes, in fragment order. */
  nodeIds: string[]
  /** Edges that could not be restored (missing endpoint, duplicate or cycle). */
  skippedEdges: number
}

export type ClipboardWriter = (text: string) => Promise<void>

const clipboardVersion = 1
const envelopeKey = 'elkgraph'
/** Canvas-space offset applied when a copied node is pasted. */
const copyOffset = 40
const dangerousKeys = new Set(['__proto__', 'prototype', 'constructor'])

function clone<T>(value: T): T {
  return structuredClone(value)
}

function defaultWriteText(text: string): Promise<void> {
  if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
    return Promise.resolve()
  }
  return navigator.clipboard.writeText(text).catch(() => {
    // System clipboard access is best-effort; the in-memory clipboard is
    // authoritative for same-tab copy/paste.
  })
}

function sanitizePosition(value: unknown): GraphPosition | undefined {
  if (typeof value !== 'object' || value === null) {
    return undefined
  }
  const { x, y } = value as Record<string, unknown>
  return typeof x === 'number' && Number.isFinite(x)
    && typeof y === 'number' && Number.isFinite(y)
    ? { x, y }
    : undefined
}

function isFragmentNode(value: unknown): value is ClipboardFragmentNode {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const candidate = value as Record<string, unknown>
  return typeof candidate.id === 'string' && typeof candidate.label === 'string'
}

function isFragmentEdge(value: unknown): value is ClipboardFragmentEdge {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const candidate = value as Record<string, unknown>
  return typeof candidate.sourceNodeId === 'string' && typeof candidate.targetNodeId === 'string'
}

/**
 * Copy only the supported, JSON-safe fields and drop prototype-polluting keys
 * from clipboard-controlled data.
 */
function sanitizeFragmentNode(node: ClipboardFragmentNode): ClipboardFragmentNode {
  const result: ClipboardFragmentNode = { id: node.id, label: node.label }
  const position = sanitizePosition(node.position)
  if (position) {
    result.position = position
  }
  for (const [key, value] of Object.entries(node)) {
    if (key === 'id' || key === 'label' || key === 'position' || dangerousKeys.has(key)) {
      continue
    }
    result[key] = value
  }
  return result
}

function uniqueCopyLabel(label: string, existing: Set<string>): string {
  if (!existing.has(label)) {
    return label
  }

  let candidate = `${label} (copy)`
  let index = 2
  while (existing.has(candidate)) {
    candidate = `${label} (copy ${index})`
    index += 1
  }
  return candidate
}

/**
 * Build a clipboard fragment.
 *
 * - `copy` captures the nodes and only edges whose endpoints are both inside
 *   the selection, so duplicating a node does not duplicate external edges.
 * - `cut` also captures incident edges, so pasting restores the node in the
 *   flow when the neighbouring nodes still exist.
 */
export function createFragment(
  graph: Graph,
  nodeIds: readonly string[],
  kind: ClipboardFragmentKind,
): GraphFragment | undefined {
  const ids = new Set(nodeIds)
  const nodes = graph.nodes
    .filter((node) => ids.has(node.id))
    .map((node) => clone(node) as ClipboardFragmentNode)
  if (nodes.length === 0) {
    return undefined
  }

  const edges = graph.edges
    .filter((edge) => kind === 'cut'
      ? ids.has(edge.sourceNodeId) || ids.has(edge.targetNodeId)
      : ids.has(edge.sourceNodeId) && ids.has(edge.targetNodeId))
    .map(({ sourceNodeId, targetNodeId }) => ({ sourceNodeId, targetNodeId }))

  return { version: clipboardVersion, kind, nodes, edges }
}

export function serializeFragment(fragment: GraphFragment): string {
  const envelope: ClipboardEnvelope = {
    [envelopeKey]: clipboardVersion,
    fragment,
  }
  return JSON.stringify(envelope)
}

/** Parse our versioned envelope, returning undefined for unrelated text. */
export function parseClipboardText(text: string): GraphFragment | undefined {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return undefined
  }

  if (typeof parsed !== 'object' || parsed === null) {
    return undefined
  }

  const envelope = parsed as { elkgraph?: unknown; fragment?: unknown }
  if (envelope.elkgraph !== clipboardVersion || typeof envelope.fragment !== 'object' || envelope.fragment === null) {
    return undefined
  }

  const fragment = envelope.fragment as Partial<GraphFragment>
  if (fragment.version !== clipboardVersion
    || (fragment.kind !== 'copy' && fragment.kind !== 'cut')
    || !Array.isArray(fragment.nodes)
    || !Array.isArray(fragment.edges)) {
    return undefined
  }

  const nodes = fragment.nodes.filter(isFragmentNode).map(sanitizeFragmentNode)
  if (nodes.length === 0) {
    return undefined
  }
  const edges = fragment.edges.filter(isFragmentEdge).map(({ sourceNodeId, targetNodeId }) => ({
    sourceNodeId,
    targetNodeId,
  }))

  return { version: clipboardVersion, kind: fragment.kind, nodes, edges }
}

/**
 * Insert a fragment into the graph. Nodes get new IDs and copied labels are
 * de-duplicated. Edges are restored only when both endpoints exist and the
 * graph rules accept them.
 */
export function pasteFragment(graph: Graph, fragment: GraphFragment): PasteResult {
  const idMap = new Map<string, string>()
  const nodeIds: string[] = []
  const labels = new Set(graph.nodes.map((node) => node.label))

  for (const source of fragment.nodes) {
    const sourcePosition = source.position
    const position = sourcePosition
      ? {
        x: sourcePosition.x + (fragment.kind === 'copy' ? copyOffset : 0),
        y: sourcePosition.y + (fragment.kind === 'copy' ? copyOffset : 0),
      }
      : undefined

    const node = graph.addNode(position)
    const data = clone(source)
    node.label = uniqueCopyLabel(data.label, labels)
    labels.add(node.label)

    for (const [key, value] of Object.entries(data)) {
      if (key === 'id' || key === 'label' || key === 'position' || dangerousKeys.has(key)) {
        continue
      }
      ;(node as unknown as Record<string, unknown>)[key] = value
    }

    idMap.set(source.id, node.id)
    nodeIds.push(node.id)
  }

  let skippedEdges = 0
  for (const edge of fragment.edges) {
    const sourceId = idMap.get(edge.sourceNodeId) ?? edge.sourceNodeId
    const targetId = idMap.get(edge.targetNodeId) ?? edge.targetNodeId
    if (!graph.getNode(sourceId) || !graph.getNode(targetId)) {
      skippedEdges += 1
      continue
    }

    try {
      graph.addEdge(sourceId, targetId)
    } catch {
      skippedEdges += 1
    }
  }

  return { nodeIds, skippedEdges }
}

/**
 * In-memory clipboard with best-effort system clipboard mirroring.
 *
 * Same-tab paste always uses the in-memory fragment, so it does not depend on
 * clipboard permissions. The system clipboard carries a versioned envelope
 * for cross-tab paste on desktop.
 */
export class GraphClipboard {
  private fragment?: GraphFragment
  private lastWrittenText?: string
  private consumedCutText?: string
  private readonly listeners = new Set<() => void>()

  constructor(private readonly writeText: ClipboardWriter = defaultWriteText) {}

  get hasContent(): boolean {
    return this.fragment !== undefined
  }

  get kind(): ClipboardFragmentKind | undefined {
    return this.fragment?.kind
  }

  set(fragment: GraphFragment): void {
    this.fragment = clone(fragment)
    this.emit()
  }

  write(fragment: GraphFragment): void {
    this.consumedCutText = undefined
    const text = serializeFragment(fragment)
    this.lastWrittenText = text
    this.set(fragment)
    void this.writeText(text)
  }

  read(): GraphFragment | undefined {
    return this.fragment ? clone(this.fragment) : undefined
  }

  /**
   * Downgrade a cut fragment after its first paste so subsequent pastes act as
   * copies instead of re-wiring incident edges or re-importing the stale cut.
   */
  consumeCut(): void {
    if (this.fragment?.kind !== 'cut') {
      return
    }
    this.consumedCutText = this.lastWrittenText
    const nodeIds = new Set(this.fragment.nodes.map(({ id }) => id))
    const downgraded: GraphFragment = {
      version: clipboardVersion,
      kind: 'copy',
      nodes: clone(this.fragment.nodes),
      edges: this.fragment.edges
        .filter((edge) => nodeIds.has(edge.sourceNodeId) && nodeIds.has(edge.targetNodeId))
        .map(({ sourceNodeId, targetNodeId }) => ({ sourceNodeId, targetNodeId })),
    }
    this.set(downgraded)
    const text = serializeFragment(downgraded)
    this.lastWrittenText = text
    void this.writeText(text)
  }

  /** Import a system-clipboard payload. Returns false for unrelated text or a consumed cut. */
  importText(text: string): boolean {
    if (text === this.consumedCutText) {
      return false
    }
    const fragment = parseClipboardText(text)
    if (!fragment) {
      return false
    }
    this.consumedCutText = undefined
    this.lastWrittenText = text
    this.fragment = fragment
    this.emit()
    return true
  }

  clear(): void {
    const hadContent = this.fragment !== undefined
    this.fragment = undefined
    this.lastWrittenText = undefined
    this.consumedCutText = undefined
    if (hadContent) {
      this.emit()
    }
  }

  /** Notify when clipboard availability or fragment kind changes. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener()
    }
  }
}
