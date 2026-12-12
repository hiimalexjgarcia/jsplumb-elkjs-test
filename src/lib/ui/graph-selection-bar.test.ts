import { describe, expect, it } from 'vitest'
import {
  computeSelectionBarState,
  type SelectionBarAction,
  type SelectionBarState,
} from './graph-selection-bar'

const baseState: SelectionBarState = {
  canUndo: false,
  canRedo: false,
  hasClipboard: false,
  pendingAddNode: false,
  editingLabel: false,
}

function visibleActions(state: SelectionBarState): SelectionBarAction[] {
  const { buttons } = computeSelectionBarState(state)
  return (Object.keys(buttons) as SelectionBarAction[]).filter((action) => buttons[action].visible)
}

describe('computeSelectionBarState', () => {
  it('stays hidden in a clean idle state', () => {
    expect(computeSelectionBarState(baseState).visible).toBe(false)
  })

  it('shows node actions when a node is selected and disables paste when clipboard is empty', () => {
    const view = computeSelectionBarState({
      ...baseState,
      selectionType: 'node',
    })

    expect(view.visible).toBe(true)
    expect(visibleActions({ ...baseState, selectionType: 'node' })).toEqual([
      'undo',
      'redo',
      'edit',
      'copy',
      'cut',
      'paste',
      'delete',
    ])
    expect(view.buttons.paste.disabled).toBe(true)
    expect(view.buttons.undo.disabled).toBe(true)
    expect(view.buttons.redo.disabled).toBe(true)
    expect(view.buttons.delete.label).toBe('Delete')
  })

  it('enables paste and dynamic history labels when clipboard and history are populated', () => {
    const view = computeSelectionBarState({
      ...baseState,
      selectionType: 'node',
      hasClipboard: true,
      canUndo: true,
      canRedo: true,
      undoLabel: 'Delete node',
      redoLabel: 'Add node',
    })

    expect(view.buttons.paste.disabled).toBe(false)
    expect(view.buttons.undo).toMatchObject({ disabled: false, label: 'Undo delete node' })
    expect(view.buttons.redo).toMatchObject({ disabled: false, label: 'Redo add node' })
  })

  it('shows edge actions when an edge is selected and gates paste on clipboard content', () => {
    const withoutClipboard: SelectionBarState = {
      ...baseState,
      selectionType: 'edge',
    }
    const withoutView = computeSelectionBarState(withoutClipboard)

    expect(withoutView.visible).toBe(true)
    expect(visibleActions(withoutClipboard)).toEqual(['undo', 'redo', 'insert', 'delete'])
    expect(withoutView.buttons.delete.label).toBe('Delete edge')

    const withClipboard: SelectionBarState = {
      ...withoutClipboard,
      hasClipboard: true,
    }
    expect(visibleActions(withClipboard)).toEqual(['undo', 'redo', 'insert', 'paste', 'delete'])
  })

  it('collapses to undo, redo, paste, and add when nothing is selected with clipboard content', () => {
    const state: SelectionBarState = {
      ...baseState,
      hasClipboard: true,
    }

    expect(computeSelectionBarState(state).visible).toBe(true)
    expect(visibleActions(state)).toEqual(['undo', 'redo', 'paste', 'add'])
  })

  it('shows only undo and redo when history exists with no selection or clipboard', () => {
    const state: SelectionBarState = {
      ...baseState,
      canUndo: true,
    }

    expect(computeSelectionBarState(state).visible).toBe(true)
    expect(visibleActions(state)).toEqual(['undo', 'redo'])
    expect(computeSelectionBarState({ ...baseState, canRedo: true }).visible).toBe(true)
  })

  it('shows the add action as pressed while node placement is active', () => {
    const state: SelectionBarState = {
      ...baseState,
      pendingAddNode: true,
    }
    const view = computeSelectionBarState(state)

    expect(view.visible).toBe(true)
    expect(visibleActions(state)).toEqual(['undo', 'redo', 'add'])
    expect(view.buttons.add).toMatchObject({
      visible: true,
      pressed: true,
      label: 'Cancel add',
    })
  })

  it('hides the bar while editing a node label regardless of selection, history, or clipboard', () => {
    const view = computeSelectionBarState({
      selectionType: 'node',
      canUndo: true,
      canRedo: true,
      undoLabel: 'Delete node',
      redoLabel: 'Add node',
      hasClipboard: true,
      pendingAddNode: true,
      editingLabel: true,
    })

    expect(view.visible).toBe(false)
  })
})
