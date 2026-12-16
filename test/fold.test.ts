// Subtask links (0.6.1): a subtask's wave link (`projectId`) is left out of the drawing and the
// layout while its parent task is shown (fold.js). Synthetic data only.
import { depsRequire } from '../build/deps.mjs'
import { assert, test } from 'orca/testing'
// @ts-expect-error plain JS module without type declarations
import { foldedEdges } from '../panel/tram/fold.js'
// @ts-expect-error plain JS module without type declarations
import { edgeKind, legendModel } from '../panel/tram/style.js'
// @ts-expect-error plain JS module without type declarations
import { edgeWeight, forceSettings, radialSeed } from '../panel/tram/layout.js'

type Edge = { source: string; target: string; type: string; tree: boolean }
type Node = { key: string; kind: string; state: string; tree_parent: string | null; role?: string }

/** A wave with `tasks` tasks of `subs` subtasks each, as `tm export graph` has them: every task and subtask links its wave. */
function wave(tasks: number, subs: number, id = 'w') {
  const nodes: Node[] = [{ key: id, kind: 'wave', state: 'active', tree_parent: null }]
  const edges: Edge[] = []
  for (let t = 0; t < tasks; t++) {
    const task = `${id}t${t}`
    nodes.push({ key: task, kind: 'task', state: 'todo', tree_parent: id, role: 'branch' })
    edges.push({ source: task, target: id, type: 'projectId', tree: true })
    for (let s = 0; s < subs; s++) {
      const sub = `${task}s${s}`
      nodes.push({ key: sub, kind: 'task', state: 'todo', tree_parent: task })
      edges.push({ source: sub, target: task, type: 'parentId', tree: true })
      edges.push({ source: sub, target: id, type: 'projectId', tree: false })
    }
  }
  return { nodes, edges }
}

const all = () => true

test('fold: a subtask loses its wave link while its parent task is shown, and only then', () => {
  const { edges } = wave(2, 3)
  const folded: Set<Edge> = foldedEdges(edges, all)
  assert.equal(folded.size, 6)
  for (const e of folded) assert.ok(e.type === 'projectId' && !e.tree && e.source.includes('s'), `${e.source} > ${e.target}`)
  // Tasks keep their wave link; every subtask keeps its parent link.
  assert.equal(edges.filter((e) => e.type === 'projectId' && !folded.has(e)).length, 2)
  assert.equal(edges.filter((e) => e.type === 'parentId' && !folded.has(e)).length, 6)
  // Parent task hidden (filter or ticks): its subtasks fall back to the wave, the others do not.
  const hidden = foldedEdges(edges, (k: string) => k !== 'wt0')
  assert.equal(hidden.size, 3)
  assert.ok([...hidden].every((e: Edge) => e.source.startsWith('wt1s')))
  // A subtask in another wave than its parent task keeps its own wave link.
  const cross = [...edges, { source: 'xt0', target: 'x', type: 'projectId', tree: true }, { source: 'xt0s0', target: 'wt0', type: 'parentId', tree: true }, { source: 'xt0s0', target: 'x', type: 'projectId', tree: false }]
  assert.ok(![...foldedEdges(cross, all)].some((e: Edge) => e.source === 'xt0s0'))
  // A parent task that is not in the export at all: nothing to hang off, the wave link stays.
  assert.equal(foldedEdges(edges.filter((e) => e.source !== 'wt0' && e.target !== 'wt0'), all).size, 3)
})

test('fold: the legend lists only lines that are drawn', () => {
  const { nodes, edges } = wave(2, 3)
  const drawn = (shown: (k: string) => boolean) => {
    const folded = foldedEdges(edges, shown)
    return edges.filter((e) => shown(e.source) && shown(e.target) && !folded.has(e))
  }
  // Before 0.6.1 the subtasks' wave links were the only "Other link" lines here.
  assert.deepEqual(legendModel(nodes, edges).lines.map((l: { id: string }) => l.id), ['tree', 'link'])
  assert.deepEqual(legendModel(nodes, drawn(all)).lines.map((l: { id: string }) => l.id), ['tree'])
  const noParent = (k: string) => k !== 'wt0'
  const lines = drawn(noParent)
  assert.deepEqual(legendModel(nodes.filter((n) => noParent(n.key)), lines).lines.map((l: { id: string }) => l.id), ['tree', 'link'])
  assert.equal(lines.filter((e) => edgeKind(e) === 'link').length, 3)
})

test('fold: subtasks gather round their parent task, the wave keeps one line per task', () => {
  const requireBuild = depsRequire()
  const Graph = requireBuild('graphology')
  const fa2 = requireBuild('graphology-layout-forceatlas2')
  const { nodes, edges } = wave(4, 7)   // 33 nodes: the small-graph weights
  const seed = radialSeed(nodes)
  const layout = (list: Edge[]) => {
    const g = new Graph({ multi: true })
    for (const n of nodes) g.addNode(n.key, { x: seed[n.key][0], y: seed[n.key][1], size: 5 })
    for (const e of list) g.addEdge(e.source, e.target, { weight: edgeWeight(e, nodes.length > 40) })
    fa2.assign(g, { iterations: 800, settings: forceSettings(nodes.length), getEdgeWeight: 'weight' })
    return { g, at: (k: string) => [g.getNodeAttribute(k, 'x'), g.getNodeAttribute(k, 'y')] as number[] }
  }
  const folded = foldedEdges(edges, all)
  const before = layout(edges)
  const after = layout(edges.filter((e) => !folded.has(e)))
  assert.equal(before.g.degree('w'), 4 + 28)
  assert.equal(after.g.degree('w'), 4)
  const d = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1])
  const subs = nodes.filter((n) => n.tree_parent && n.tree_parent !== 'w')
  const tasks = nodes.filter((n) => n.tree_parent === 'w').map((n) => n.key)
  // Every subtask sits nearer its own parent task than any other task.
  const nearest = (pos: (k: string) => number[], n: Node) => tasks.reduce((best, t) => (d(pos(n.key), pos(t)) < d(pos(n.key), pos(best)) ? t : best))
  assert.equal(subs.filter((n) => nearest(after.at, n) === n.tree_parent).length, subs.length)
  // Its parent task is close and the wave farther than before: the subtasks no longer hug the wave.
  const ratio = (pos: (k: string) => number[]) => subs.reduce((s, n) => s + d(pos(n.key), pos(n.tree_parent!)) / d(pos(n.key), pos('w')), 0) / subs.length
  assert.ok(ratio(after.at) < ratio(before.at), `after ${ratio(after.at).toFixed(2)}, before ${ratio(before.at).toFixed(2)}`)
  assert.equal(edgeWeight({ type: 'parentId', tree: true }, false), 2)
  assert.equal(edgeWeight({ type: 'parentId', tree: true }, true), 4)
})
