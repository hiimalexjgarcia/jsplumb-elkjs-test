interface LabelChangeDetail {
  label: string
}

export interface NodeCompletionState {
  /** Whether the node renders a completion checkbox. */
  visible: boolean
  /** Whether the checkbox is checked. */
  completed: boolean
  /** Whether the checkbox is disabled (for example while predecessors are incomplete). */
  disabled: boolean
}

interface CompletionChangeDetail {
  completed: boolean
}

/** Max gap between two taps that counts as a double-tap. */
const doubleTapMaxIntervalMs = 320
/** Max distance the finger may drift between the two taps. */
const doubleTapMoveThresholdPx = 12

const blockedCheckboxTitle = 'Complete predecessor tasks to unlock this task.'

export class GraphNodeElement extends HTMLElement {
  private editingInput?: HTMLInputElement
  private readonly checkbox: HTMLInputElement
  private completionState: NodeCompletionState = {
    visible: false,
    completed: false,
    disabled: false,
  }
  private lastTapTime = 0
  private lastTapX = 0
  private lastTapY = 0

  constructor() {
    super()

    const shadow = this.attachShadow({ mode: 'open' })
    shadow.innerHTML = `
      <style>
        :host {
          display: block;
          position: absolute;
        }

        .node {
          box-sizing: border-box;
          display: flex;
          align-items: center;
          gap: 0.4rem;
          width: 100%;
          height: 100%;
          padding: 0 0.5rem;
          border: 1px solid black;
          background-color: rgb(240, 240, 240);
          box-shadow: rgba(0, 0, 0, .25) 3px 3px 3px;
        }

        @media (prefers-color-scheme: dark) {
          .node {
            border-color: #6c757d;
            background-color: #343a40;
            color: #f8f9fa;
            box-shadow: rgba(0, 0, 0, .5) 3px 3px 3px;
          }

          .graph-node-checkbox {
            accent-color: #6ea8fe;
          }
        }

        @media (prefers-contrast: more) {
          .node {
            border-width: 2px;
          }
        }

        .graph-node-checkbox {
          flex: 0 0 auto;
          width: 1rem;
          height: 1rem;
          margin: 0;
          accent-color: #0d6efd;
          cursor: pointer;
        }

        .graph-node-checkbox[hidden] {
          display: none;
        }

        .graph-node-checkbox:disabled {
          cursor: not-allowed;
        }

        .graph-node-checkbox:focus-visible {
          outline: 2px solid #0d6efd;
          outline-offset: 2px;
        }

        .graph-node-content {
          display: flex;
          flex: 1 1 auto;
          align-items: center;
          min-width: 0;
          height: 100%;
        }

        slot {
          display: contents;
        }

        input[type="text"] {
          box-sizing: border-box;
          width: 100%;
          height: 100%;
          font: inherit;
        }

        ::slotted(.graph-node-label) {
          display: block;
          width: 100%;
          min-width: 0;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
      </style>
      <div class="node">
        <input class="graph-node-checkbox" type="checkbox" hidden />
        <div class="graph-node-content"><slot></slot></div>
      </div>
    `

    const checkbox = shadow.querySelector<HTMLInputElement>('.graph-node-checkbox')
    if (!checkbox) {
      throw new Error('Graph node checkbox not found')
    }
    this.checkbox = checkbox
    this.checkbox.addEventListener('change', () => {
      this.dispatchEvent(new CustomEvent<CompletionChangeDetail>('completion-change', {
        bubbles: true,
        composed: true,
        detail: { completed: this.checkbox.checked },
      }))
    })

    this.addEventListener('dblclick', (event) => {
      if (!this.isCheckboxEvent(event)) {
        this.startEditing()
      }
    })
    // Touch devices do not fire dblclick, so detect a double-tap manually.
    this.addEventListener('pointerup', (event) => {
      if (event.pointerType !== 'touch' || this.editingInput || this.isCheckboxEvent(event)) {
        return
      }
      const now = performance.now()
      const moved = Math.hypot(event.clientX - this.lastTapX, event.clientY - this.lastTapY)
      if (now - this.lastTapTime < doubleTapMaxIntervalMs && moved < doubleTapMoveThresholdPx) {
        this.lastTapTime = 0
        this.startEditing()
        return
      }
      this.lastTapTime = now
      this.lastTapX = event.clientX
      this.lastTapY = event.clientY
    })
  }

  connectedCallback(): void {
    // The connection handle lives in the light DOM (so it survives label
    // edits, which only swap the rendered slot) and is positioned over the
    // node centre by the page stylesheet. It must be added here (not in the
    // constructor) because custom element constructors may not insert children.
    if (!this.querySelector(':scope > .graph-endpoint')) {
      const endpoint = document.createElement('span')
      endpoint.className = 'graph-endpoint'
      endpoint.setAttribute('aria-hidden', 'true')
      this.appendChild(endpoint)
    }
  }

  editLabel(): void {
    this.startEditing()
  }

  /** Current label text, independent of the connection handle child. */
  getLabel(): string {
    return this.labelElement?.textContent ?? ''
  }

  /** Set the label text, creating the label span if needed. */
  setLabel(label: string): void {
    let span = this.labelElement
    if (!span) {
      span = document.createElement('span')
      span.className = 'graph-node-label'
      this.prepend(span)
    }
    span.textContent = label
    this.syncAccessibility()
  }

  /** Configure the completion checkbox shown inside the node. */
  setCompletionState(state: NodeCompletionState): void {
    this.completionState = { ...state }
    this.checkbox.hidden = !state.visible
    this.checkbox.checked = state.completed
    this.checkbox.disabled = state.disabled
    this.checkbox.title = state.disabled ? blockedCheckboxTitle : ''
    this.syncAccessibility()
  }

  getCompletionState(): NodeCompletionState {
    return { ...this.completionState }
  }

  private get labelElement(): HTMLSpanElement | null {
    return this.querySelector<HTMLSpanElement>(':scope > .graph-node-label')
  }

  private isCheckboxEvent(event: Event): boolean {
    return event.composedPath().includes(this.checkbox)
  }

  private syncAccessibility(): void {
    const label = this.getLabel()

    if (!this.completionState.visible) {
      this.setAttribute('role', 'button')
      this.setAttribute('aria-label', `Node: ${label}`)
      this.removeAttribute('aria-description')
      this.checkbox.setAttribute('aria-label', 'Mark complete')
      return
    }

    this.setAttribute('role', 'group')
    const status = this.completionState.completed
      ? 'complete'
      : this.completionState.disabled
        ? 'waiting for predecessors'
        : 'ready'
    this.setAttribute('aria-label', `Task: ${label} (${status})`)
    if (this.completionState.disabled) {
      this.setAttribute('aria-description', blockedCheckboxTitle)
    } else {
      this.removeAttribute('aria-description')
    }
    this.checkbox.setAttribute(
      'aria-label',
      this.completionState.completed ? `Mark "${label}" incomplete` : `Mark "${label}" complete`,
    )
  }

  private startEditing(): void {
    if (this.editingInput) {
      return
    }

    const nodeContent = this.shadowRoot?.querySelector('.graph-node-content')
    if (!nodeContent) {
      return
    }

    const originalLabel = this.getLabel()
    const input = document.createElement('input')
    input.type = 'text'
    input.value = originalLabel
    input.setAttribute('aria-label', `Edit label for node ${this.id}`)
    this.editingInput = input
    this.dispatchEvent(new Event('label-edit-start', { bubbles: true, composed: true }))
    nodeContent.replaceChildren(input)
    input.focus()
    input.select()

    const finishEditing = (save: boolean): void => {
      if (this.editingInput !== input) {
        return
      }

      this.editingInput = undefined
      const label = save ? input.value : originalLabel
      this.setLabel(label)
      nodeContent.replaceChildren(document.createElement('slot'))
      this.dispatchEvent(new Event('label-edit-end', { bubbles: true, composed: true }))

      if (save && label !== originalLabel) {
        this.dispatchEvent(new CustomEvent<LabelChangeDetail>('label-change', {
          bubbles: true,
          composed: true,
          detail: { label },
        }))
      }
    }

    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        finishEditing(true)
      } else if (event.key === 'Escape') {
        finishEditing(false)
      }
    })
    input.addEventListener('blur', () => finishEditing(true))
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'graph-node': GraphNodeElement
  }

  interface HTMLElementEventMap {
    'label-change': CustomEvent<LabelChangeDetail>
    'label-edit-start': Event
    'label-edit-end': Event
    'completion-change': CustomEvent<CompletionChangeDetail>
  }
}

customElements.define('graph-node', GraphNodeElement)
