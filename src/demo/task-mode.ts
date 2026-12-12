import type { GraphNode } from '../lib/graph/graph'
import type { GraphNodeElement } from '../lib/ui/graph-node-element'
import { isNodeCompleted, isTaskReady, type TaskNode, type TaskGraph } from './task-graph'

const checkboxClass = 'task-checkbox'
const checkboxHitClass = 'task-checkbox-hit'
const blockedTitle = 'Complete predecessor tasks to unlock this task.'
/** Matches the same touch-first query the stylesheets use. */
const touchQuery = '(hover: none), (pointer: coarse)'

/** Build one task-details popover for the whole graph. */
function createDetailsPanel(): HTMLDivElement {
  const panel = document.createElement('div')
  panel.className = 'task-details'
  panel.hidden = true
  panel.setAttribute('role', 'dialog')
  panel.setAttribute('aria-label', 'Task details')
  panel.innerHTML = `
    <div class="task-details__header">
      <span class="task-details__status small text-secondary"></span>
      <button type="button" class="btn-close btn-close-sm" aria-label="Close task details"></button>
    </div>
    <p class="task-details__label"></p>
    <button type="button" class="btn btn-sm btn-outline-secondary task-details__edit">Edit label</button>
  `
  return panel
}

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
  private details?: HTMLDivElement
  private detailsNodeId?: string
  private detailsTrigger?: GraphNodeElement

  constructor(
    private readonly graph: TaskGraph,
    private readonly container: HTMLElement,
    private readonly onChange: () => void = () => {},
    private readonly record: (
      label: string,
      message: string,
      mutate: () => void,
    ) => void = (_label, _message, mutate) => mutate(),
  ) {}

  mount(): void {
    if (this.listeners) {
      return
    }

    const listeners = new AbortController()
    this.listeners = listeners
    this.container.addEventListener('graph-rendered', () => {
      this.hideDetails()
      this.sync()
    }, { signal: listeners.signal })
    this.container.addEventListener('label-change', () => this.sync(), { signal: listeners.signal })
    // Phones and tablets cannot hover, so a tap on a clipped label opens the
    // full text instead of relying on the `title` tooltip.
    this.container.addEventListener('click', (event) => this.handleDetailsClick(event), { signal: listeners.signal })
    this.container.addEventListener('wheel', () => this.hideDetails(), { signal: listeners.signal, passive: true })
    document.addEventListener('pointerdown', (event) => {
      const panel = this.details
      if (!panel || panel.hidden) {
        return
      }
      if (event.target instanceof Node && panel.contains(event.target)) {
        return
      }
      this.hideDetails()
    }, { capture: true, signal: listeners.signal })
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        this.hideDetails()
      }
    }, { signal: listeners.signal })
    this.sync()
  }

  dispose(): void {
    this.listeners?.abort()
    this.listeners = undefined
    this.details?.remove()
    this.details = undefined
    this.detailsNodeId = undefined
    this.detailsTrigger = undefined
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
    // as a native tooltip on hover and flag clipped labels for the tap panel.
    const labelElement = element.querySelector<HTMLElement>(':scope > .graph-node-label')
    if (labelElement) {
      if (labelElement.getAttribute('title') !== node.label) {
        labelElement.setAttribute('title', node.label)
      }
      element.classList.toggle(
        'task-label-truncated',
        labelElement.scrollHeight > labelElement.clientHeight + 1,
      )
    }
  }

  private handleDetailsClick(event: MouseEvent): void {
    if (!window.matchMedia(touchQuery).matches) {
      return
    }
    const target = event.target
    if (!(target instanceof Element)) {
      return
    }
    const label = target.closest('.graph-node-label')
    const node = label?.closest('graph-node')
    if (!label || !node || !node.classList.contains('task-label-truncated')) {
      return
    }
    this.showDetails(node as GraphNodeElement)
  }

  private showDetails(element: GraphNodeElement): void {
    const node = this.graph.nodes.find((candidate) => candidate.id === element.id)
    if (!node) {
      return
    }
    const panel = this.ensureDetails()
    const status = isNodeCompleted(node)
      ? 'Complete'
      : isTaskReady(this.graph, node.id)
        ? 'Ready to start'
        : 'Waiting for predecessors'
    panel.querySelector<HTMLElement>('.task-details__status')!.textContent = status
    panel.querySelector<HTMLElement>('.task-details__label')!.textContent = node.label
    this.detailsNodeId = node.id
    this.detailsTrigger = element
    panel.hidden = false
    this.positionDetails(element, panel)
  }

  private hideDetails(): void {
    const panel = this.details
    if (!panel) {
      return
    }
    const focusWasInside = panel.contains(document.activeElement)
    panel.hidden = true
    this.detailsNodeId = undefined
    // Return focus to the task when the card is closed from inside it.
    if (focusWasInside) {
      this.detailsTrigger?.focus()
    }
    this.detailsTrigger = undefined
  }

  private ensureDetails(): HTMLDivElement {
    if (this.details) {
      return this.details
    }
    const panel = createDetailsPanel()
    panel.querySelector('.btn-close')?.addEventListener('click', () => this.hideDetails())
    panel.querySelector('.task-details__edit')?.addEventListener('click', () => {
      const nodeId = this.detailsNodeId
      this.hideDetails()
      if (nodeId) {
        this.container
          .querySelector<GraphNodeElement>(`graph-node[id="${CSS.escape(nodeId)}"]`)
          ?.editLabel()
      }
    })
    // Taps on the card must not pan the canvas or clear the selection.
    panel.addEventListener('pointerdown', (event) => event.stopPropagation())
    panel.addEventListener('click', (event) => event.stopPropagation())
    ;(this.container.closest('.graph-viewport') ?? this.container).appendChild(panel)
    this.details = panel
    return panel
  }

  private positionDetails(element: GraphNodeElement, panel: HTMLDivElement): void {
    const host = panel.parentElement
    if (!host) {
      return
    }
    const bounds = host.getBoundingClientRect()
    const nodeBounds = element.getBoundingClientRect()
    const margin = 8
    const width = panel.offsetWidth
    const height = panel.offsetHeight
    const maxLeft = Math.max(margin, bounds.width - width - margin)
    const maxTop = Math.max(margin, bounds.height - height - margin)
    const left = Math.min(maxLeft, Math.max(margin,
      nodeBounds.left - bounds.left + nodeBounds.width / 2 - width / 2))
    let top = nodeBounds.bottom - bounds.top + margin
    if (top + height > bounds.height - margin) {
      top = nodeBounds.top - bounds.top - height - margin
    }
    panel.style.left = `${left}px`
    panel.style.top = `${Math.min(maxTop, Math.max(margin, top))}px`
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
      const completed = checkbox.checked
      this.record('Toggle task completion', 'Completion restored.', () => {
        ;(node as TaskNode).completed = completed
      })
      // Readiness of every dependent task can change, so re-sync the scene.
      this.sync()
      this.onChange()
    })

    hitArea.appendChild(checkbox)
    element.appendChild(hitArea)
    return checkbox
  }
}
