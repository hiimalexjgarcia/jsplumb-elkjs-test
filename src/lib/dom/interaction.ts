/** Event-path predicates shared by the app controllers and the node element. */

const nonTextInputTypes = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'hidden',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
])

/** True when the event path targets a text-entry field (text input/textarea/contenteditable). */
export function isEditablePath(path: EventTarget[]): boolean {
  return path.some((entry) => {
    if (typeof HTMLInputElement !== 'undefined' && entry instanceof HTMLInputElement) {
      return !nonTextInputTypes.has((entry.type || 'text').toLowerCase())
    }
    if (typeof HTMLTextAreaElement !== 'undefined' && entry instanceof HTMLTextAreaElement) {
      return true
    }
    return typeof HTMLElement !== 'undefined' && entry instanceof HTMLElement && entry.isContentEditable
  })
}

/**
 * True when the event path targets a control that handles its own activation,
 * such as a checkbox inside a node's light DOM. Label-edit, selection, drag,
 * and context-menu gestures should not fire when one of these is the target.
 */
export function isInteractivePath(path: EventTarget[]): boolean {
  return path.some((entry) => {
    if ((typeof HTMLInputElement !== 'undefined' && entry instanceof HTMLInputElement)
      || (typeof HTMLTextAreaElement !== 'undefined' && entry instanceof HTMLTextAreaElement)
      || (typeof HTMLSelectElement !== 'undefined' && entry instanceof HTMLSelectElement)
      || (typeof HTMLButtonElement !== 'undefined' && entry instanceof HTMLButtonElement)
      || (typeof HTMLAnchorElement !== 'undefined' && entry instanceof HTMLAnchorElement)) {
      return true
    }
    if (typeof HTMLElement === 'undefined' || !(entry instanceof HTMLElement)) {
      return false
    }
    return entry.isContentEditable || entry.dataset?.graphEdit === 'ignore'
  })
}
