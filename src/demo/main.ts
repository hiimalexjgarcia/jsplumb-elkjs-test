import '../lib/ui/graph-node-element'
import 'bootstrap/dist/css/bootstrap.css'
import 'bootstrap-icons/font/bootstrap-icons.css'
import '../scss/styles.scss'
import { GraphEditor } from '../lib/app/graph-editor'
import { sampleGraph, taskGraphOptions } from './fixtures/sample-graph'
import { Graph, type GraphNode } from '../lib/graph/graph'

const STORAGE_KEY = 'task-graph-state'

function loadGraph(): Graph {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed?.nodes) && Array.isArray(parsed?.edges)) {
        const nodes = parsed.nodes.map((node: GraphNode) => ({
          ...node,
          completed: node.completed === true,
        }))
        return new Graph(nodes, parsed.edges, taskGraphOptions)
      }
    }
  } catch {
    // Ignore corrupt storage and fall back to sample.
  }
  return sampleGraph
}

const graph = loadGraph()

const root = document.querySelector<HTMLElement>('#graph-editor')
if (!root) {
  throw new Error('Graph editor root element not found')
}

const editor = new GraphEditor(root, graph)
editor.mount()

window.addEventListener('beforeunload', () => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(graph))
})
