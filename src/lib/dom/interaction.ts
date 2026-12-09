/** Event-path predicates shared by the app controllers and the node element. */

/** True when the event path targets a text-entry field (input/textarea/contenteditable). */
export function isEditablePath(path: EventTarget[]): boolean {
  return path.some((entry) =>
    entry instanceof HTMLInputElement
    || entry instanceof HTMLTextAreaElement
    || (entry instanceof HTMLElement && entry.isContentEditable))
}

/**
 * True when the event path targets a control that handles its own activation,
 * such as a checkbox inside a node's light DOM. Label-edit gestures should not
 * start when one of these is the actual target.
 */
export function isInteractivePath(path: EventTarget[]): boolean {
  return path.some((entry) => {
    if (entry instanceof HTMLInputElement
      || entry instanceof HTMLTextAreaElement
      || entry instanceof HTMLSelectElement
      || entry instanceof HTMLButtonElement
      || entry instanceof HTMLAnchorElement) {
      return true
    }
    if (!(entry instanceof HTMLElement)) {
      return false
    }
    return entry.isContentEditable || entry.dataset.graphEdit === 'ignore'
  })
}
