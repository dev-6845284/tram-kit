// The to-do list model (todo-model.js): codenames, the list filter, search and grouping by
// project and wave. Synthetic data only (test/fixtures/graph.json comes from tools/make-fixture.mjs).
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assert, test } from 'orca/testing'
// @ts-expect-error plain JS module without type declarations
import { localDay, matchesQuery, passesTodoFilter, rowCount, scopeNote, splitCodename, tickedKeep, todoGroups, todoScope } from '../panel/tram/todo-model.js'
// @ts-expect-error plain JS module without type declarations
import { annotate } from '../panel/tram/stages.js'
// @ts-expect-error plain JS module without type declarations
import { Forest, Selection } from '../panel/tram/tree-model.js'
// @ts-expect-error plain JS module without type declarations
import { searchNodes } from '../panel/tram/data.js'

type Node = Record<string, any>
const here = dirname(fileURLToPath(import.meta.url))

function node(key: string, kind: string, extra: Node = {}): Node {
  return { key, kind, state: 'todo', title: key, tree_parent: null, depth: 0, order: 0, path: `${key}.md`, archived: false, ...extra }
}

/** A project with two chained waves (as tm exports them) and tasks in the newer wave. */
function vault() {
  const nodes = [
    node('p', 'project', { state: 'active', title: 'Project One' }),
    node('w1', 'wave', { state: 'active', title: 'W01 old', tree_parent: 'p', depth: 1 }),
    node('w2', 'wave', { state: 'active', title: 'W02 new', tree_parent: 'w1', depth: 2 }),
    node('t1', 'task', { title: 'TODO VIEW - list mode', tree_parent: 'w2', order: 0, size: 'L', priority: 'high', progress: 10 }),
    node('s1', 'task', { title: 'TODO VIEW probe - fields', tree_parent: 't1', role: 'leaf', state: 'in-progress', progress: 50 }),
    node('s2', 'task', { title: 'TODO VIEW build - code', tree_parent: 't1', role: 'leaf', state: 'done', updated: '2026-12-12' }),
    node('t2', 'task', { title: 'plain old task', tree_parent: 'w2', order: 1, state: 'done', updated: '2026-12-01' }),
    node('t3', 'task', { title: 'PIXEL ZOOM v2 - zoom again', tree_parent: 'w1', state: 'cancelled' }),
    node('loose', 'task', { title: 'ORPHAN TASK - no wave' })
  ]
  annotate(nodes, [])
  return { nodes, forest: new Forest(nodes) }
}

const keys = (groups: any[]) => groups.map((g) => [g.key, g.rows.map((r: any) => `${r.key}@${r.depth}`)])

test('splitCodename: CODENAME - text, versions, a leading capitals run, and titles without one', () => {
  assert.deepEqual(splitCodename('TODO VIEW - TRAM panel to-do list'), { codename: 'TODO VIEW', rest: 'TRAM panel to-do list' })
  assert.deepEqual(splitCodename('PIXEL ZOOM v2 - zoom again'), { codename: 'PIXEL ZOOM v2', rest: 'zoom again' })
  assert.deepEqual(splitCodename('TODO VIEW probe - fields'), { codename: 'TODO VIEW', rest: 'probe - fields' })
  assert.deepEqual(splitCodename('API docs'), { codename: null, rest: 'API docs' })
  assert.deepEqual(splitCodename('P cedar river'), { codename: null, rest: 'P cedar river' })
  assert.deepEqual(splitCodename('plain old task'), { codename: null, rest: 'plain old task' })
  assert.deepEqual(splitCodename(''), { codename: null, rest: '' })
})

test('localDay: a bare date stays, a datetime becomes the local day, junk is null', () => {
  assert.equal(localDay('2026-12-12'), '2026-12-12')
  const at = new Date(2026, 11, 12, 23, 30)
  assert.equal(localDay(at.toISOString()), '2026-12-12')
  assert.equal(localDay('nope'), null)
  assert.equal(localDay(undefined), null)
})

test('passesTodoFilter: open, in progress and done today', () => {
  const { nodes } = vault()
  const by = new Map(nodes.map((n) => [n.key, n]))
  assert.equal(passesTodoFilter(by.get('t1'), 'open', '2026-12-12'), true)
  assert.equal(passesTodoFilter(by.get('s1'), 'open', '2026-12-12'), true)
  assert.equal(passesTodoFilter(by.get('t3'), 'open', '2026-12-12'), false)
  assert.equal(passesTodoFilter(by.get('s1'), 'progress', '2026-12-12'), true)
  assert.equal(passesTodoFilter(by.get('t1'), 'progress', '2026-12-12'), false)
  assert.equal(passesTodoFilter(by.get('s2'), 'today', '2026-12-12'), true)
  assert.equal(passesTodoFilter(by.get('t2'), 'today', '2026-12-12'), false)
})

test('todoGroups: grouped by wave under its project, in tree order, subtasks indented under a listed task', () => {
  const { forest } = vault()
  const open = todoGroups(forest, { filter: 'open', today: '2026-12-12' })
  assert.deepEqual(keys(open), [['w2', ['t1@0', 's1@1']], ['', ['loose@0']]])
  assert.equal(open[0].project.key, 'p')
  assert.equal(open[0].wave.key, 'w2')
  assert.equal(open[0].rows[0].codename, 'TODO VIEW')
  assert.equal(open[1].project, null)
  assert.equal(rowCount(open), 3)
  // The parent is not listed (not done today): the subtask moves up to depth 0.
  assert.deepEqual(keys(todoGroups(forest, { filter: 'today', today: '2026-12-12' })), [['w2', ['s2@0']]])
  assert.deepEqual(keys(todoGroups(forest, { filter: 'progress', today: '2026-12-12' })), [['w2', ['s1@0']]])
})

test('todoGroups: search and the tree filter narrow the list; read-only (nodes unchanged)', () => {
  const { nodes, forest } = vault()
  const before = JSON.stringify(nodes)
  assert.deepEqual(keys(todoGroups(forest, { query: 'probe', today: '2026-12-12' })), [['w2', ['s1@0']]])
  assert.deepEqual(keys(todoGroups(forest, { query: 'ORPHAN', today: '2026-12-12' })), [['', ['loose@0']]])
  assert.deepEqual(keys(todoGroups(forest, { keep: (n: Node) => n.key !== 't1', today: '2026-12-12' })), [['w2', ['s1@0']], ['', ['loose@0']]])
  assert.equal(matchesQuery(nodes[3], '  '), true)
  assert.equal(JSON.stringify(nodes), before)
})

test('search shares its matcher with the header search (data.js matchRank)', () => {
  const { nodes } = vault()
  const header = searchNodes(nodes, 'todo view', () => true).map((r: Node) => r.key).sort()
  const list = nodes.filter((n) => n.kind === 'task' && matchesQuery(n, 'todo view')).map((n) => n.key).sort()
  assert.deepEqual(list, header)
})

test('todoGroups on the synthetic fixture: only open tasks, every row has its wave and project', () => {
  const doc = JSON.parse(readFileSync(join(here, 'fixtures/graph.json'), 'utf8'))
  annotate(doc.nodes, doc.edges)
  const groups = todoGroups(new Forest(doc.nodes), { filter: 'open', today: '2026-12-12' })
  assert.ok(groups.length > 0)
  for (const g of groups) {
    assert.equal(g.wave?.kind, 'wave')
    assert.equal(g.project?.kind, 'project')
    for (const r of g.rows) assert.ok(['new', 'defined', 'progress', 'blocked'].includes(r.node.stage))
  }
})

/** A Selection with no storage behind it (tests only tick and untick). */
const ticks = () => new Selection({ get: async () => null, set: async () => {} })

test('tickedKeep: a partly ticked wave or task does not pull in its unticked children', () => {
  const { forest } = vault()
  const sel = ticks()
  sel.toggle(forest, 's1')  // untick one subtask: t1, w2, w1 and p turn partly ticked
  const states = sel.states(forest)
  assert.equal(states.get('t1'), 'mixed')
  assert.equal(states.get('w2'), 'mixed')
  const keep = tickedKeep(sel)
  assert.deepEqual(keys(todoGroups(forest, { keep, today: '2026-12-12' })), [['w2', ['t1@0']], ['', ['loose@0']]])
  // Untick the whole project, then tick only task t1's own box back on (its subtasks stay off).
  sel.setAll(forest, true)
  sel.toggle(forest, 'p')
  sel.off.delete('t1')
  assert.equal(sel.states(forest).get('p'), 'mixed')
  assert.deepEqual(keys(todoGroups(forest, { keep: tickedKeep(sel), today: '2026-12-12' })), [['w2', ['t1@0']], ['', ['loose@0']]])
})

test('tickedKeep: ticks apply whatever the Tree ticks reach is (default graph), and the tree filter still narrows', () => {
  const { forest } = vault()
  const sel = ticks()
  assert.equal(sel.reach, 'graph')
  sel.setAll(forest, false)
  sel.toggle(forest, 'w2')  // a wave ticked: only its tasks
  assert.deepEqual(keys(todoGroups(forest, { keep: tickedKeep(sel), today: '2026-12-12' })), [['w2', ['t1@0', 's1@1']]])
  const noLeaves = tickedKeep(sel, (n: Node) => n.role !== 'leaf')
  assert.deepEqual(keys(todoGroups(forest, { keep: noLeaves, today: '2026-12-12' })), [['w2', ['t1@0']]])
})

test('todoScope and scopeNote: all ticked, some ticked, nothing ticked holds tasks', () => {
  const { forest } = vault()
  const sel = ticks()
  assert.deepEqual(todoScope(forest, tickedKeep(sel)), { ticked: 6, total: 6 })
  assert.equal(scopeNote({ ticked: 6, total: 6 }).text, 'All tree items ticked · 6 tasks. Untick in the Tree tab to narrow.')
  sel.toggle(forest, 'w2')
  const some = todoScope(forest, tickedKeep(sel))
  assert.deepEqual(some, { ticked: 2, total: 6 })
  assert.deepEqual(scopeNote(some), { empty: false, text: 'From ticked tree items · 2 of 6 tasks' })
  sel.setAll(forest, false)
  sel.toggle(forest, 'w1')  // the older wave (the tree shows chained waves side by side): only t3, cancelled
  assert.deepEqual(todoScope(forest, tickedKeep(sel)), { ticked: 1, total: 6 })
  sel.setAll(forest, false)
  const none = scopeNote(todoScope(forest, tickedKeep(sel)))
  assert.equal(none.empty, true)
  assert.match(none.text, /Tick projects or waves in the Tree tab/)
})
