export type GraphNodeElement = HTMLElementTagNameMap['graph-node']

/** Elements that count as "the graph" for hit-testing empty canvas space. */
const GRAPH_ELEMENT_SELECTOR = 'graph-node, .graph-endpoint, .graph-edges path[data-edge-id]'

/** The graph-node element on an event path, if any (pierces shadow DOM). */
export function nodeFromPath(path: EventTarget[]): GraphNodeElement | undefined {
  return path.find(
    (target): target is GraphNodeElement =>
      target instanceof HTMLElement && target.localName === 'graph-node',
  )
}

/** The edge path element on an event path, if any. */
export function edgeFromPath(path: EventTarget[]): SVGPathElement | undefined {
  return path.find(
    (target): target is SVGPathElement =>
      target instanceof SVGPathElement && target.dataset.edgeId !== undefined,
  )
}

/** The connection handle (endpoint dot) on an event path, if any. */
export function endpointFromPath(path: EventTarget[]): HTMLElement | undefined {
  return path.find(
    (target): target is HTMLElement =>
      target instanceof HTMLElement && target.classList.contains('graph-endpoint'),
  )
}

/** The graph-node element whose bounding box contains the given client point. */
export function nodeAtPoint(container: ParentNode, x: number, y: number): GraphNodeElement | undefined {
  return Array.from(container.querySelectorAll<GraphNodeElement>('graph-node'))
    .find((node) => {
      const bounds = node.getBoundingClientRect()
      return x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom
    })
}

/** The node targeted by an event, falling back to a hit-test at its client point. */
export function nodeFromPathOrPoint(
  path: EventTarget[],
  container: ParentNode,
  x: number,
  y: number,
): GraphNodeElement | undefined {
  return nodeFromPath(path) ?? nodeAtPoint(container, x, y)
}

/** True when the event path targets a text-entry field (input/textarea/contenteditable). */
export function isEditablePath(path: EventTarget[]): boolean {
  return path.some((entry) =>
    entry instanceof HTMLInputElement
    || entry instanceof HTMLTextAreaElement
    || (entry instanceof HTMLElement && entry.isContentEditable))
}

/** True when the topmost element at the client point is (inside) a graph element. */
export function isGraphElementAtPoint(clientX: number, clientY: number): boolean {
  const target = document.elementFromPoint(clientX, clientY)
  return target !== null && target.closest(GRAPH_ELEMENT_SELECTOR) !== null
}