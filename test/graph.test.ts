// Pure modules of the TRAM panel: theme contrast, stage mapping, filter and selection models,
// Markdown safety and the seed layout. Fixture data is synthetic (tools/make-fixture.mjs).
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { depsRequire } from '../build/deps.mjs'
import { fileURLToPath } from 'node:url'
import { assert, test } from 'orca/testing'
// @ts-expect-error plain JS module without type declarations
import { contrast, edgeKind, edgeLook, EDGE_KINDS, legendModel, STAGES, TYPES } from '../panel/tram/style.js'
// @ts-expect-error plain JS module without type declarations
import { DEFAULTS, resolveTheme, ThemeStore } from '../panel/tram/themes.js'
// @ts-expect-error plain JS module without type declarations
import { annotate, restageAgents, workingAgents } from '../panel/tram/stages.js'
// @ts-expect-error plain JS module without type declarations
import { FilterModel } from '../panel/tram/filter.js'
// @ts-expect-error plain JS module without type declarations
import { Forest, Selection } from '../panel/tram/tree-model.js'
// @ts-expect-error plain JS module without type declarations
import { render } from '../panel/tram/markdown.js'
// @ts-expect-error plain JS module without type declarations
import { CLUSTER_GRAVITY, easeShare, edgeWeight, fitFrame, forceSettings, GRAVITY, labelBox, meanShift, radialSeed } from '../panel/tram/layout.js'
import { MAX_FIT_PX, sizeScale } from '../panel/tram/fit.js'
// @ts-expect-error plain JS module without type declarations
import { clip, fittingLabels, labelWidth, relabelOnResize, shortTitle, updateLabels } from '../panel/tram/labels.js'

type Node = { key: string; kind: string; state: string; type: string; stage: string; tree_parent: string | null; size?: string; session_id?: string }
const here = dirname(fileURLToPath(import.meta.url))
const fixture = () => JSON.parse(readFileSync(join(here, 'fixtures/graph.json'), 'utf8')) as { nodes: Node[]; edges: { source: string; target: string; type: string }[] }
const THEMES = [resolveTheme('dark', '#e6e6e6', '#1e1e1e'), resolveTheme('light', '#1f2328', '#ffffff')]
const memoryStorage = () => {
  const data = new Map<string, unknown>()
  return { data, get: async (k: string) => data.get(k) ?? null, set: async (k: string, v: unknown) => { data.set(k, JSON.parse(JSON.stringify(v))) } }
}

test('every node colour reaches 3:1 contrast on its theme background', () => {
  for (const theme of THEMES) {
    for (const key of [...STAGES.map((s: { id: string }) => s.id), 'memory', 'summary', 'structure', 'agent']) {
      if (key === 'archived' || key === 'canceled') continue // meant to recede
      const ratio = contrast(theme[key], theme.background)
      assert.ok(ratio >= 3, `${theme.mode} ${key}: ${ratio.toFixed(2)}`)
    }
  }
})

test('built-in colours are distinct within a mode', () => {
  for (const mode of ['dark', 'light'] as const) {
    const colors = Object.values(DEFAULTS[mode]) as string[]
    assert.equal(new Set(colors).size, colors.length)
  }
})

test('a custom theme overrides colours per mode and is stored', async () => {
  const storage = memoryStorage()
  const store = await new ThemeStore(storage).load()
  const t = store.create('Mine')
  store.update(t.id, { dark: { done: '#00ff00', background: '#000000' } })
  const resolved = resolveTheme('dark', '#e6e6e6', '#1e1e1e', store.active().dark)
  assert.equal(resolved.done, '#00ff00')
  assert.equal(resolved.background, '#000000')
  const again = await new ThemeStore(storage).load()
  assert.equal(again.current, t.id)
  await again.remove(t.id)
  assert.equal(again.current, 'orca')
})

test('stages: tasks, containers, memory and agents', () => {
  const { nodes, edges } = fixture()
  annotate(nodes, edges, {})
  const by = (kind: string) => nodes.filter((n) => n.kind === kind)
  for (const n of nodes) {
    assert.ok(TYPES.some((t: { id: string }) => t.id === n.type), `${n.key} type ${n.type}`)
    assert.ok(STAGES.some((s: { id: string }) => s.id === n.stage), `${n.key} stage ${n.stage}`)
  }
  assert.ok(by('task').some((n) => n.state === 'todo' && !n.size && n.stage === 'new'))
  assert.ok(by('task').every((n) => n.state !== 'cancelled' || n.stage === 'canceled'))
  assert.ok(by('wave').some((n) => n.stage === 'archived'))
  assert.ok(by('fact').some((n) => n.stage === 'archived') && by('fact').some((n) => n.stage === 'canceled'))
  const idle = by('session').find((n) => n.key.includes('idle'))!
  assert.equal(idle.stage, 'new')
  const working = by('session').find((n) => !n.key.includes('idle'))!
  assert.equal(working.stage, 'progress')
  assert.deepEqual(restageAgents(nodes, edges, { [working.session_id!]: 'waiting' }).includes(working.key), true)
  assert.equal(working.stage, 'blocked')
})

test('stages: a todo task waiting on an open dependency is blocked', () => {
  const nodes = [
    { key: 'a', kind: 'task', state: 'todo', size: 'S', tree_parent: null },
    { key: 'b', kind: 'task', state: 'todo', size: 'S', tree_parent: null },
    { key: 'c', kind: 'task', state: 'todo', size: 'S', tree_parent: null },
    { key: 'd', kind: 'task', state: 'done', tree_parent: null }
  ] as unknown as Node[]
  annotate(nodes, [{ source: 'a', target: 'b', type: 'dependencies' }, { source: 'c', target: 'd', type: 'dependencies' }])
  assert.deepEqual(nodes.map((n) => n.stage), ['blocked', 'defined', 'defined', 'done'])
})

test('stages: an open task a live agent works on is in progress', () => {
  const nodes = [
    { key: 't', kind: 'task', state: 'todo', size: 'S', tree_parent: null },
    { key: 's', kind: 'session', state: 'live', tree_parent: 't' }
  ] as unknown as Node[]
  annotate(nodes, [{ source: 's', target: 't', type: 'task' }])
  assert.deepEqual(nodes.map((n) => n.stage), ['progress', 'progress'])
})

test('filter: cells, rows, columns, all, named sets and reach', async () => {
  const storage = memoryStorage()
  const f = await new FilterModel(storage).load()
  assert.equal(f.isOn('fact', 'archived'), false)
  f.toggleGroup(f.row('done'))
  assert.equal(f.isOn('task', 'done'), false)
  f.toggleGroup(f.row('done'))
  assert.equal(f.isOn('task', 'done'), true)
  f.toggleGroup(f.column('fact'))
  assert.equal(f.isOn('fact', 'archived'), true)
  f.saveSet('Facts too')
  f.toggleGroup(f.all())
  assert.equal(f.active, null)
  f.applySet('Facts too')
  assert.equal(f.isOn('fact', 'archived'), true)
  f.reach = 'tree'
  await f.save()
  const again = await new FilterModel(storage).load()
  assert.deepEqual([again.active, again.reach, again.appliesTo('graph')], ['Facts too', 'tree', false])
})

test('tree: forest order, recursive ticks, sets linked to a project', async () => {
  const { nodes, edges } = fixture()
  annotate(nodes, edges)
  const forest = new Forest(nodes)
  assert.deepEqual(forest.roots.map((n: Node) => n.kind), ['realm', 'realm', 'realm'])
  const realm = forest.roots[0].key
  const sel = await new Selection(memoryStorage()).load()
  sel.toggle(forest, realm)
  for (const k of forest.subtree(realm)) assert.equal(sel.isOn(k), false)
  const child = forest.children(realm)[0].key
  sel.toggle(forest, child)
  assert.equal(sel.states(forest).get(realm), 'mixed')
  sel.saveSet('Only one branch')
  sel.linkActive({ id: 'p1', name: 'P' })
  sel.setAll(forest, true)
  assert.equal(sel.forProject('p1')?.name, 'Only one branch')
  assert.equal(sel.applySet('Only one branch'), true)
  assert.equal(sel.isOn(realm), false)
  assert.equal(sel.isOn(child), true)
})

test('markdown escapes HTML and links wikilinks only to known notes', () => {
  const html = render('# <script>x</script>\n\n[[a|Alpha]] [[zz]] <img src=x onerror=alert(1)>', (t: string) => (t === 'a' ? 'key-a' : null))
  assert.ok(!html.includes('<script>'))
  assert.ok(!html.includes('<img'))
  assert.match(html, /data-key="key-a">Alpha<\/a>/)
  assert.match(html, /<span class="wl-missing">zz<\/span>/)
})

test('markdown lists, code fences and quotes', () => {
  const html = render('- one\n- two\n\n```\n<b>\n```\n> quote')
  assert.match(html, /<ul>\n<li>one<\/li>\n<li>two<\/li>\n<\/ul>/)
  assert.match(html, /<pre><code>&lt;b&gt;<\/code><\/pre>/)
  assert.match(html, /<blockquote>quote<\/blockquote>/)
})

test('radial seed is deterministic and places every node', () => {
  const nodes = [
    { key: 'r', tree_parent: null }, { key: 'a', tree_parent: 'r' }, { key: 'b', tree_parent: 'r' },
    { key: 'c', tree_parent: 'a' }, { key: 'x', tree_parent: 'missing' }
  ]
  const one = radialSeed(nodes)
  assert.deepEqual(Object.keys(one).sort(), ['a', 'b', 'c', 'r', 'x'])
  assert.deepEqual(radialSeed(nodes), one)
  for (const [x, y] of Object.values(one) as [number, number][]) assert.ok(Number.isFinite(x) && Number.isFinite(y))
})

test('fitFrame: points and their labels end inside the padded stage after the zoom', () => {
  const stage = { w: 360, h: 352, pad: 24 }
  const points = [
    { x: 100, y: 40, w: 120 }, { x: 140, y: 50, w: 90 }, { x: 60, y: 300, w: 150 }, { x: 200, y: 310, w: 60 }
  ]
  const f = fitFrame(points, stage.w, stage.h, stage.pad)
  // Zooming by k about the stage centre, then moving point (f.x, f.y) to the centre.
  const at = (p: { x: number; y: number }) => ({
    x: stage.w / 2 + f.k * (p.x - f.x), y: stage.h / 2 + f.k * (p.y - f.y)
  })
  for (const p of points) {
    const q = at(p)
    assert.ok(q.x >= stage.pad - 0.5 && q.x + p.w <= stage.w - stage.pad + 0.5, `x ${q.x} + ${p.w}`)
    assert.ok(q.y >= stage.pad - 0.5 && q.y <= stage.h - stage.pad + 0.5, `y ${q.y}`)
  }
  // Tight: the labelled width or the height fills its room, within a pixel.
  const xs = points.map((p) => at(p).x)
  const ys = points.map((p) => at(p).y)
  const spanX = Math.max(...points.map((p, i) => xs[i] + p.w)) - Math.min(...xs)
  const spanY = Math.max(...ys) - Math.min(...ys)
  assert.ok(Math.abs(spanX - (stage.w - 2 * stage.pad)) < 1 || Math.abs(spanY - (stage.h - 2 * stage.pad)) < 1, `${spanX} ${spanY}`)
  // A wide label row: the width is the limit.
  const wide = fitFrame([{ x: 100, y: 100, w: 200 }, { x: 120, y: 110, w: 200 }], 360, 352, 24)
  assert.ok(Math.abs(wide.k * 20 + 200 - 312) < 1, `wide k ${wide.k}`)
  // One node alone does not divide by zero.
  const one = fitFrame([{ x: 10, y: 10, w: 0 }], 360, 352, 24)
  assert.ok(Number.isFinite(one.k) && Number.isFinite(one.x) && Number.isFinite(one.y))
})

test('fittingLabels: a label leaves a neighbour on its right and the stage edge alone', () => {
  const items = [
    { key: 'realm', x: 100, y: 100, r: 16, w: 80, rank: 16000 },
    { key: 'core', x: 150, y: 100, r: 13, w: 90, rank: 13000 },   // right of realm: its label must not go right
    { key: 'edge', x: 330, y: 200, r: 10, w: 120, rank: 10000 }    // near the right edge
  ]
  const sides = fittingLabels(items, 360, 300)
  assert.equal(sides.size, 3)
  assert.notEqual(sides.get('realm'), 'right')
  assert.notEqual(sides.get('edge'), 'right')
  assert.equal(sides.get('core'), 'right')
})

test('fittingLabels: a small graph of seven notes, fitted as fitView does, labels every node at 360 and 500 px', () => {
  // labelWidth measures with a canvas: 6 px a character stands in for it in Node.
  const g = globalThis as { document?: unknown }
  g.document ??= { createElement: () => ({ getContext: () => ({ font: '', measureText: (t: string) => ({ width: t.length * 6 }) }) }) }
  // Two realms after a layout (layout units): one with its memory core, a trunk and two branches,
  // the other with only its core. Up to 0.6.1 sigma's own label grid dropped one of these at 500 px.
  const notes = [
    { key: 'branch1', x: 140, y: 427, size: 8, title: 'Local tools' },
    { key: 'trunk', x: 145, y: 545, size: 10, title: 'Workbench' },
    { key: 'branch2', x: 45, y: 617, size: 8, title: 'This host and its agent setup' },
    { key: 'core1', x: 290, y: 527, size: 13, title: 'Memory alpha' },
    { key: 'realm1', x: 363, y: 604, size: 16, title: 'Realm alpha' },
    { key: 'realm2', x: 162, y: 751, size: 16, title: 'Realm beta' },
    { key: 'core2', x: 252, y: 743, size: 13, title: 'Memory beta' }
  ]
  for (const width of [360, 500]) {
    const height = 352
    const points = notes.map((n) => ({ ...n, w: Math.min(width * 0.3, labelWidth(shortTitle(n.title)) + MAX_FIT_PX) }))
    const frame = fitFrame(points, width, height, 24)
    const screen = points.map((p) => ({ ...p, x: width / 2 + frame.k * (p.x - frame.x), y: height / 2 + frame.k * (p.y - frame.y) }))
    const scale = sizeScale(screen, 1)
    const items = screen.map((p) => ({ key: p.key, x: p.x, y: p.y, r: p.size * scale, w: labelWidth(shortTitle(p.title)), rank: p.size * 1000 }))
    const sides = fittingLabels(items, width, height)
    assert.deepEqual([...sides.keys()].sort(), notes.map((n) => n.key).sort(), `${width} px: ${[...sides]}`)
  }
})

test('sizeScale: caps the largest node and keeps close neighbours apart', () => {
  const far = [{ x: 0, y: 0, size: 20 }, { x: 300, y: 0, size: 10 }]
  assert.ok(Math.abs(sizeScale(far, 2) * 20 * 2 - MAX_FIT_PX) < 1e-9)
  const near = [{ x: 0, y: 0, size: 20 }, { x: 30, y: 0, size: 10 }]
  const s = sizeScale(near, 2)
  assert.ok((20 + 10) * s * 2 <= 0.6 * 30 + 1e-9, `radii ${(20 + 10) * s * 2}`)
  assert.equal(sizeScale(far, 0.01), 1)   // a large vault (tiny px per unit) keeps its sizes
})

test('forceSettings: hubs in a chain stay close, so clusters are readable after a fit', () => {
  // The panel's own graphology and ForceAtlas2 (build dependencies), run synchronously.
  const requireBuild = depsRequire()
  const Graph = requireBuild('graphology')
  const fa2 = requireBuild('graphology-layout-forceatlas2')
  // Five hubs in a chain (realm → memory core → ...), each with 18 notes: 95 nodes, past LABELLED.
  const nodes: { key: string; tree_parent: string | null }[] = []
  for (let h = 0; h < 5; h++) {
    nodes.push({ key: `hub${h}`, tree_parent: h ? `hub${h - 1}` : null })
    for (let i = 0; i < 18; i++) nodes.push({ key: `n${h}-${i}`, tree_parent: `hub${h}` })
  }
  const seed = radialSeed(nodes)
  const spread = (settings: object) => {
    const g = new Graph()
    for (const n of nodes) g.addNode(n.key, { x: seed[n.key][0], y: seed[n.key][1], size: n.key.startsWith('hub') ? 8 : 4 })
    for (const n of nodes) if (n.tree_parent) g.addEdge(n.key, n.tree_parent, { weight: 1 })
    fa2.assign(g, { iterations: 800, settings, getEdgeWeight: 'weight' })
    const xs: number[] = g.mapNodes((_k: string, a: { x: number }) => a.x)
    const ys: number[] = g.mapNodes((_k: string, a: { y: number }) => a.y)
    const length = (s: string, t: string) => Math.hypot(g.getNodeAttribute(s, 'x') - g.getNodeAttribute(t, 'x'), g.getNodeAttribute(s, 'y') - g.getNodeAttribute(t, 'y'))
    const edges = (g.mapEdges((_k: string, _a: unknown, s: string, t: string) => length(s, t)) as number[]).sort((a, b) => a - b)
    // Extent over the median edge: how many edge lengths the fit has to squeeze into the stage.
    return Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / edges[edges.length >> 1]
  }
  const compact = spread(forceSettings(nodes.length))
  const loose = spread({ ...forceSettings(nodes.length), gravity: 0.05 })   // 0.5.2 on graphs over 40 nodes
  assert.ok(compact < 8, `extent ${compact.toFixed(1)} edge lengths`)
  assert.ok(compact < 0.7 * loose, `compact ${compact.toFixed(1)}, 0.5.2 ${loose.toFixed(1)}`)
  // Small graphs keep 0.5.2's settings.
  assert.equal(forceSettings(7).gravity, 1)
  assert.equal(forceSettings(7).strongGravityMode, true)
})

test('edgeWeight: past LABELLED nodes, notes gather round their own core and cores keep apart', () => {
  const requireBuild = depsRequire()
  const Graph = requireBuild('graphology')
  const fa2 = requireBuild('graphology-layout-forceatlas2')
  // A realm with four cores of 12 notes each; every other note depends on a note of the next core.
  const nodes = [{ key: 'realm', tree_parent: null as string | null }]
  const edges: { source: string; target: string; type: string; tree: boolean }[] = []
  for (let h = 0; h < 4; h++) {
    nodes.push({ key: `hub${h}`, tree_parent: 'realm' })
    edges.push({ source: `hub${h}`, target: 'realm', type: 'up', tree: true })
    for (let i = 0; i < 12; i++) {
      nodes.push({ key: `n${h}-${i}`, tree_parent: `hub${h}` })
      edges.push({ source: `n${h}-${i}`, target: `hub${h}`, type: 'up', tree: true })
      if (i % 2 === 0) edges.push({ source: `n${h}-${i}`, target: `n${(h + 1) % 4}-${i + 1}`, type: 'dependencies', tree: false })
    }
  }
  const seed = radialSeed(nodes)
  const at = (settings: object, clustered: boolean) => {
    const g = new Graph()
    for (const n of nodes) g.addNode(n.key, { x: seed[n.key][0], y: seed[n.key][1], size: n.key.startsWith('n') ? 4 : 8 })
    for (const e of edges) g.addEdge(e.source, e.target, { weight: edgeWeight(e, clustered) })
    fa2.assign(g, { iterations: 800, settings, getEdgeWeight: 'weight' })
    return (k: string) => [g.getNodeAttribute(k, 'x'), g.getNodeAttribute(k, 'y')] as number[]
  }
  // Mean distance of a note to its core over the mean distance from a core to the nearest other one.
  const spread = (pos: (k: string) => number[]) => {
    const d = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1])
    const hubs = [0, 1, 2, 3].map((h) => pos(`hub${h}`))
    const own = nodes.filter((n) => n.key.startsWith('n')).reduce((s, n) => s + d(pos(n.key), pos(n.tree_parent!)), 0) / 48
    return own / (hubs.reduce((s, a, i) => s + Math.min(...hubs.filter((_, j) => j !== i).map((b) => d(a, b))), 0) / 4)
  }
  const now = spread(at(forceSettings(nodes.length), true))
  const before = spread(at({ ...forceSettings(nodes.length), gravity: GRAVITY }, false))   // 0.5.3–0.5.6
  assert.ok(now < 0.8 * before, `spread ${now.toFixed(2)}, 0.5.6 ${before.toFixed(2)}`)
  assert.equal(forceSettings(nodes.length).gravity, CLUSTER_GRAVITY)
  // Small graphs keep their weights; agents' loose links and work links are the same at any size.
  assert.equal(edgeWeight({ type: 'dependencies', tree: false }, false), 1)
  assert.equal(edgeWeight({ type: 'projectId', tree: true }, false), 2)
  assert.equal(edgeWeight({ type: 'task', tree: false }, true), 8)
  assert.equal(edgeWeight({ type: 'up', tree: false, agentLoose: true }, true), 0.1)
})

test('fittingLabels: the important label wins, colliding ones are left out, zooming in shows more', () => {
  const items = [
    { key: 'realm', x: 100, y: 100, r: 20, w: 80, rank: 16000 },
    { key: 'fact1', x: 100, y: 108, r: 4, w: 120, rank: 5001 },   // on the realm: every side covers it
    { key: 'fact2', x: 300, y: 250, r: 4, w: 60, rank: 5000 },
    { key: 'off', x: 900, y: 100, r: 4, w: 60, rank: 9000 }        // off the stage
  ]
  const fit = fittingLabels(items, 400, 300)
  assert.ok(fit.has('realm') && fit.has('fact2'))
  assert.ok(!fit.has('fact1') && !fit.has('off'))
  // Zoomed in 3× about (100, 100): fact1 moves away from the realm and gets its label.
  const zoomed = items.map((n) => ({ ...n, x: 100 + 3 * (n.x - 100), y: 100 + 3 * (n.y - 100) }))
  assert.ok(fittingLabels(zoomed, 400, 300).has('fact1'))
})

test('relabelOnResize: after the stage shrinks, no label is left past an edge', () => {
  // labelWidth measures with a canvas: 6 px a character stands in for it in Node.
  const g = globalThis as { document?: unknown }
  g.document ??= { createElement: () => ({ getContext: () => ({ font: '', measureText: (t: string) => ({ width: t.length * 6 }) }) }) }
  // 60 nodes on a 900 × 400 stage (sigma keeps the camera on a resize, so the picture stays centred).
  const keys = Array.from({ length: 60 }, (_, i) => `n${i}`)
  const at = new Map(keys.map((k, i) => [k, { x: 30 + (i % 15) * 60, y: 40 + Math.floor(i / 15) * 100 }]))
  let size = { width: 900, height: 400 }
  const handlers: Record<string, () => void> = {}
  let refreshes = 0
  const sigma = {
    on: (name: string, fn: () => void) => { handlers[name] = fn },
    getDimensions: () => size,
    getNodeDisplayData: (k: string) => ({ ...at.get(k), size: 4 }),
    framedGraphToViewport: (p: { x: number, y: number }) => ({ x: p.x - (900 - size.width) / 2, y: p.y }),
    scaleSize: (s: number) => s,
    refresh: () => { refreshes++; handlers.afterRender?.() }
  }
  const graph = {
    filterNodes: (keep: (k: string) => boolean) => keys.filter(keep),
    getNodeAttribute: (k: string, name: string) => (name === 'label' ? `Note ${k} with a long enough title` : 4),
    degree: () => 1
  }
  const view = { sigma, graph, hidden: new Set(), labelShown: null as Set<string> | null, labelPos: new Map(), labelText: new Map<string, string>(), labelStage: '' }
  relabelOnResize(view)
  updateLabels(view)
  const outside = () => [...view.labelPos].filter(([k, side]) => {
    const p = sigma.framedGraphToViewport(at.get(k)!)
    const box = labelBox({ ...p, r: 4, w: labelWidth(view.labelText.get(k)!) }, side)
    return box[0] < 0 || box[1] < 0 || box[2] > size.width || box[3] > size.height
  })
  assert.ok(view.labelShown!.size > 0 && outside().length === 0)
  // Sigma draws a frame at 500 px wide (a narrower panel, or a capture at another width): the
  // labels placed for 900 px are placed again and drawn at once, before any camera move.
  size = { width: 500, height: 400 }
  assert.ok(outside().length > 0, 'the labels placed for 900 px run past 500 px')
  refreshes = 0
  handlers.afterRender()
  assert.equal(refreshes, 1)
  assert.equal(view.labelStage, '500x400')
  assert.ok(view.labelShown!.size > 0)
  assert.deepEqual(outside(), [])
  // The redraw finds the size unchanged: no further redraw.
  handlers.afterRender()
  assert.equal(refreshes, 1)
})

test('clip: long titles end in an ellipsis within the width', () => {
  const measure = (t: string) => t.length * 7
  assert.equal(clip('short', 140, measure), 'short')
  const cut = clip('TRAM V5 - Windows fixes, small graph fit and node size', 140, measure)
  assert.ok(cut.endsWith('…') && measure(cut) <= 140, cut)
})

test('meanShift and easeShare: a settled layout reads as still, easing follows time', () => {
  const a = { p: [0, 0], q: [100, 0], r: [0, 100] }
  assert.equal(meanShift(a, a), 0)
  const b = { p: [1, 0], q: [101, 0], r: [1, 100] }
  assert.ok(Math.abs(meanShift(a, b) - 0.01) < 1e-9)   // 1 unit on a layout 100 wide
  assert.equal(meanShift({}, b), 0)
  assert.equal(easeShare(0, 140), 0)
  assert.ok(easeShare(33, 140) > 0.15 && easeShare(33, 140) < 0.25)
  assert.ok(easeShare(1000, 140) > 0.99)
})

test('workingAgents: live and busy (Orca first, else a recent heartbeat); sub-agents under a busy session', () => {
  const now = Date.parse('2026-01-01T12:00:00Z')
  const ago = (min: number) => new Date(now - min * 60000).toISOString()
  const nodes = [
    { key: 'ses-a', kind: 'session', state: 'live', heartbeat: ago(1), session_id: 'A' },
    { key: 'sub-a', kind: 'sub', state: 'live', heartbeat: ago(40), session_id: 'A', tree_parent: 'ses-a' },
    { key: 'ses-b', kind: 'session', state: 'live', heartbeat: ago(30), session_id: 'B' },   // idle
    { key: 'ses-c', kind: 'session', state: 'ended', heartbeat: ago(1), session_id: 'C' },   // ended
    { key: 'sub-c', kind: 'sub', state: 'ended', session_id: 'C', tree_parent: 'ses-c' },
    { key: 'ses-d', kind: 'session', state: 'live', heartbeat: ago(1), session_id: 'D' },
    { key: 'task', kind: 'task', state: 'in-progress', updated: ago(1) }
  ]
  assert.deepEqual([...workingAgents(nodes, {}, now)].sort(), ['ses-a', 'ses-d', 'sub-a'])
  // Orca's status wins over the heartbeat: D waits for the user, B works.
  assert.deepEqual([...workingAgents(nodes, { B: 'working', D: 'waiting' }, now)].sort(), ['ses-a', 'ses-b', 'sub-a'])
})

test('legendModel: lists only the looks, colours and lines shown, in legend order', () => {
  const { nodes, edges } = fixture()
  annotate(nodes, edges)
  const tasks = nodes.filter((n) => n.kind === 'task')
  const model = legendModel(tasks, [], new Set())
  assert.deepEqual(model.types.map((t: { id: string }) => t.id).filter((id: string) => !id.startsWith('task') && id !== 'subtask'), [])
  assert.ok(model.types.some((t: { id: string }) => t.id === 'task-done'), 'done tasks have their own look')
  assert.equal(model.lines.length, 0)
  assert.equal(model.working, false)
  const all = legendModel(nodes, edges, new Set([nodes.find((n) => n.kind === 'session')!.key]))
  const ids = all.types.map((t: { id: string }) => t.id)
  assert.ok(ids.indexOf('realm') < ids.indexOf('fact') && ids.indexOf('project') < ids.indexOf('task-done'), ids.join())
  assert.ok(all.colors.some((c: { note: string }) => c.note.startsWith('agent')), 'agent stages explained')
  assert.equal(all.working, true)
  // Every line kind has a label and a look in every theme.
  for (const kind of EDGE_KINDS) for (const theme of THEMES) assert.ok(edgeLook({ ...sampleEdge(kind.id) }, theme).color.startsWith('#'))
  assert.deepEqual(all.lines.map((l: { id: string }) => l.id).filter((id: string) => !EDGE_KINDS.some((k: { id: string }) => k.id === id)), [])
})

function sampleEdge(id: string) {
  const edge = { work: { type: 'task' }, agent: { type: 'up', agentLoose: true }, tree: { type: 'up', tree: true }, link: { type: 'up' } }[id] ?? { type: id }
  assert.equal(edgeKind(edge), id)
  return edge
}
