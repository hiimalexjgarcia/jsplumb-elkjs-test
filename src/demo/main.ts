import '../lib/ui/graph-node-element'
import 'bootstrap/dist/css/bootstrap.css'
import 'bootstrap-icons/font/bootstrap-icons.css'
import '../scss/styles.scss'
import './task-mode.scss'
import { GraphEditor } from '../lib/app/graph-editor'
import { sampleGraph } from './fixtures/sample-graph'
import { TaskGraph } from './task-graph'
import { TaskMode } from './task-mode'

const STORAGE_KEY = 'task-graph-state'

function loadGraph(): TaskGraph {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed?.nodes) && Array.isArray(parsed?.edges)) {
        return new TaskGraph(parsed.nodes, parsed.edges)
      }
    }
  } catch {
    // Ignore corrupt storage and fall back to sample.
  }
  return sampleGraph
}

function saveGraph(graph: TaskGraph): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(graph))
}

const graph = loadGraph()

const root = document.querySelector<HTMLElement>('#graph-editor')
if (!root) {
  throw new Error('Graph editor root element not found')
}

const canvas = root.querySelector<HTMLElement>('#graph-canvas')
if (!canvas) {
  throw new Error('Graph canvas element not found')
}

// The task layer is a demo concern: it decorates the library's nodes and
// derives readiness from the graph's existing edge data.
const taskMode = new TaskMode(graph, canvas, () => saveGraph(graph))
taskMode.mount()

const editor = new GraphEditor(root, graph)
editor.mount()

window.addEventListener('beforeunload', () => {
  saveGraph(graph)
})
