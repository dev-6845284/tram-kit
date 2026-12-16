// Demo mode in the panel (panel/tram/demo.js, footer.js): when the demo is offered and how it is marked,
// and that the demo graph reaches the drawing with its edges (worker pages and the browser harness).
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import { assert, test } from 'orca/testing'
import type { GraphEdge, GraphNode } from '../src/contract'
import * as demo from '../src/worker/demo'
import { Snapshot } from '../src/worker/snapshot'

const here = dirname(fileURLToPath(import.meta.url))

test('panel: the demo is offered when TaskMem is missing or the vault is empty, never over a vault with notes', async () => {
  // @ts-expect-error plain JS module without type declarations
  const { isEmptyVault, needsOverlay } = await import('../panel/tram/demo.js')
  const ready = { phase: 'ready', stats: { nodes: 12 } }
  assert.equal(needsOverlay({ phase: 'unconfigured' }), true)
  assert.equal(needsOverlay(ready), false)
  assert.equal(needsOverlay(null), false)
  assert.equal(isEmptyVault({ phase: 'ready', stats: { nodes: 0 } }), true)
  assert.equal(needsOverlay({ phase: 'ready', stats: { nodes: 0 } }), true)
  assert.equal(isEmptyVault({ phase: 'ready', stats: { nodes: 0 }, demo: true }), false)
  assert.equal(isEmptyVault({ phase: 'loading', stats: { nodes: 0 } }), false)
})

test('panel: the status line says Demo data and never names a vault or host while the demo is on', async () => {
  // @ts-expect-error plain JS module without type declarations
  const { statusLine } = await import('../panel/tram/footer.js')
  const status = { phase: 'ready', demo: true, stats: { nodes: 40 }, generated: '2026-12-13T08:00:00Z', sshHost: '' }
  const line = statusLine({ status, shown: 39, total: 40, firstLoad: false, arranging: false, notice: '', compat: '' })
  assert.equal(line, 'Demo data: synthetic notes, not a TaskMem vault · 39 of 40 notes in the graph')
})

/** view.js edgeKey (view.js itself loads sigma, which needs a browser). */
const edgeKey = (e: GraphEdge) => `${e.source}>${e.target}>${e.type}`

/** Checks `edges` the way the panel takes them: every end is a node, and view.js load / fold.js keep the edge. */
async function assertDrawn(nodes: GraphNode[], edges: GraphEdge[]) {
  // @ts-expect-error plain JS module without type declarations
  const { annotate } = await import('../panel/tram/stages.js')
  // @ts-expect-error plain JS module without type declarations
  const { foldedEdges } = await import('../panel/tram/fold.js')
  const keys = new Set(nodes.map((n) => n.key))
  assert.ok(edges.length > 0, 'the demo graph has edges')
  annotate(nodes, edges, demo.DEMO_AGENTS)
  const folded = foldedEdges(edges, (key: string) => keys.has(key))
  for (const e of edges) {
    assert.ok(keys.has(e.source) && keys.has(e.target), `edge ${edgeKey(e)} joins two demo nodes`)
    assert.notEqual(e.source, e.target, `edge ${edgeKey(e)} is not a self loop`)
    assert.ok(!folded.has(e), `edge ${edgeKey(e)} is not folded away`)
  }
  assert.equal(new Set(edges.map(edgeKey)).size, edges.length, 'edge keys are unique (view.js adds each key once)')
}

test('demo: the worker\'s pages carry every demo edge and the panel draws them all', async () => {
  const doc = demo.demoGraph(new Date('2026-12-13T08:00:00Z'))
  const pages = new Snapshot(doc).pages
  const nodes = pages.flatMap((p) => p.nodes)
  const edges = pages.flatMap((p) => p.edges)
  assert.equal(nodes.length, doc.nodes.length)
  assert.equal(edges.length, doc.edges.length)
  await assertDrawn(nodes, edges)
})

test('demo: the browser harness serves the demo edges on the pages its status names', async () => {
  const store = new Map<string, string>([['tram:demo.on', 'true']])
  const window: Record<string, any> = {}
  const context = {
    window, console, URLSearchParams, setTimeout,
    location: { search: '?theme=dark' },
    document: { documentElement: { classList: { add() {} }, style: { setProperty() {} } } },
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) },
    __demoModule: async () => demo
  }
  const source = readFileSync(join(here, '../dev/mock-orca.js'), 'utf8').replace("import('/demo.js')", '__demoModule()')
  runInNewContext(source, context)
  const request = window.orca.plugin.request
  const status = await request('tram.status')
  assert.equal(status.demo, true)
  const nodes: GraphNode[] = []
  const edges: GraphEdge[] = []
  for (let page = 0; page < status.pages; page++) {
    const answer = await request('tram.page', { page, generated: status.generated })
    nodes.push(...answer.nodes)
    edges.push(...answer.edges)
  }
  assert.equal(edges.length, status.stats.edges)
  await assertDrawn(nodes, edges)
})
