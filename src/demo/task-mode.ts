import type { GraphNode } from '../lib/graph/graph'
import type { GraphNodeElement } from '../lib/ui/graph-node-element'
import { isNodeCompleted, isTaskReady, type TaskNode, type TaskGraph } from './task-graph'

const checkboxClass = 'task-checkbox'
const checkboxHitClass = 'task-checkbox-hit'
const blockedTitle = 'Complete predecessor tasks to unlock this task.'

/**
 * Demo-only task behaviour for the generic `<graph-node>` element.
 *
 * The library renders each node and slots its light-DOM children, so the demo
 * can decorate nodes with a checkbox and derive readiness from `Graph.edges`
 * without touching task concepts in `src/lib`. The canvas dispatches
 * `graph-rendered` after each render and `<graph-node>` bubbles `label-change`
 * on edits, so the demo only has to re-sync on those two events.
 */
export class TaskMode {
  private listeners?: AbortController

  constructor(
    private readonly graph: TaskGraph,
    private readonly container: HTMLElement,
    private readonly onChange: () => void = () => {},
  ) {}

  mount(): void {
    if (this.listeners) {
      return
    }

    const listeners = new AbortController()
    this.listeners = listeners
    this.container.addEventListener('graph-rendered', () => this.sync(), { signal: listeners.signal })
    this.container.addEventListener('label-change', () => this.sync(), { signal: listeners.signal })
    this.sync()
  }

  dispose(): void {
    this.listeners?.abort()
    this.listeners = undefined
  }

  private sync(): void {
    const nodesById = new Map(this.graph.nodes.map((node) => [node.id, node]))
    this.container.querySelectorAll<GraphNodeElement>('graph-node').forEach((element) => {
      const node = nodesById.get(element.id)
      if (node) {
        this.syncNode(element, node)
      }
    })
  }

  private syncNode(element: GraphNodeElement, node: GraphNode): void {
    const checkbox = this.ensureCheckbox(element)
    const completed = isNodeCompleted(node)
    const ready = isTaskReady(this.graph, node.id)
    const status = completed ? 'complete' : ready ? 'ready' : 'waiting for predecessors'

    element.classList.toggle('task-blocked', !ready)
    element.classList.toggle('task-complete', completed)
    checkbox.parentElement?.classList.toggle('task-checkbox-hit--blocked', !ready)

    checkbox.checked = completed
    checkbox.disabled = !ready
    checkbox.title = ready ? '' : blockedTitle
    const checkboxLabel = completed
      ? `Mark "${node.label}" incomplete`
      : `Mark "${node.label}" complete`
    if (checkbox.getAttribute('aria-label') !== checkboxLabel) {
      checkbox.setAttribute('aria-label', checkboxLabel)
    }

    if (element.getAttribute('role') !== 'group') {
      element.setAttribute('role', 'group')
    }
    const hostLabel = `Task: ${node.label} (${status})`
    if (element.getAttribute('aria-label') !== hostLabel) {
      element.setAttribute('aria-label', hostLabel)
    }
    if (ready) {
      element.removeAttribute('aria-description')
    } else {
      element.setAttribute('aria-description', blockedTitle)
    }

    // Labels can be clipped by the node's fixed size, so expose the full text
    // as a native tooltip on hover.
    const labelElement = element.querySelector<HTMLElement>(':scope > .graph-node-label')
    if (labelElement && labelElement.getAttribute('title') !== node.label) {
      labelElement.setAttribute('title', node.label)
    }
  }

  private ensureCheckbox(element: GraphNodeElement): HTMLInputElement {
    const existing = element.querySelector<HTMLInputElement>(
      `:scope > .${checkboxHitClass} > .${checkboxClass}`,
    )
    if (existing) {
      return existing
    }

    element.classList.add('task-mode')
    // A label gives the visually small checkbox a comfortable 44px touch target.
    const hitArea = document.createElement('label')
    hitArea.className = checkboxHitClass
    hitArea.dataset.graphEdit = 'ignore'

    const checkbox = document.createElement('input')
    checkbox.type = 'checkbox'
    checkbox.className = checkboxClass
    checkbox.addEventListener('change', () => {
      const node = this.graph.nodes.find((candidate) => candidate.id === element.id)
      if (!node) {
        return
      }
      ;(node as TaskNode).completed = checkbox.checked
      // Readiness of every dependent task can change, so re-sync the scene.
      this.sync()
      this.onChange()
    })

    hitArea.appendChild(checkbox)
    element.appendChild(hitArea)
    return checkbox
  }
}
