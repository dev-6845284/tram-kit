// Hidden live agents (agent-hint-model.js): which agents the tree ticks or the type × stage filter
// hide from the graph, what Show agents changes, and the notice's text. Synthetic data only.
import { assert, test } from 'orca/testing'
// @ts-expect-error plain JS module without type declarations
import { agentRoots, hiddenAgents, hintText, shouldShow, showAgents, whyText } from '../panel/tram/agent-hint-model.js'
// @ts-expect-error plain JS module without type declarations
import { annotate } from '../panel/tram/stages.js'
// @ts-expect-error plain JS module without type declarations
import { Forest, Selection } from '../panel/tram/tree-model.js'
// @ts-expect-error plain JS module without type declarations
import { FilterModel } from '../panel/tram/filter.js'

type Node = Record<string, any>
const memory = () => {
  const data = new Map<string, unknown>()
  return { get: async (k: string) => data.get(k) ?? null, set: async (k: string, v: unknown) => void data.set(k, v) }
}

function node(key: string, kind: string, extra: Node = {}): Node {
  return { key, kind, state: 'active', title: key, tree_parent: null, depth: 0, order: 0, path: `${key}.md`, archived: false, ...extra }
}

/** Realm global with two live sessions (one with a sub-agent), an ended session and global memory; realm alpha with a task. */
function vault() {
  const nodes = [
    node('rg', 'realm', { realm: 'global', title: 'Realm global' }),
    node('cg', 'core', { realm: 'global', tree_parent: 'rg' }),
    node('fg', 'fact', { realm: 'global', tree_parent: 'cg' }),
    node('s1', 'session', { realm: 'global', state: 'live', tree_parent: 'rg' }),
    node('u1', 'sub', { realm: 'global', state: 'live', tree_parent: 's1' }),
    node('s2', 'session', { realm: 'global', state: 'live', tree_parent: 'rg' }),
    node('old', 'session', { realm: 'global', state: 'ended', ended: '2026-12-01', tree_parent: 'rg' }),
    node('ra', 'realm', { realm: 'alpha', title: 'Realm alpha' }),
    node('t1', 'task', { realm: 'alpha', state: 'todo', tree_parent: 'ra' })
  ]
  annotate(nodes, [])
  const forest = new Forest(nodes)
  const selection = new Selection(memory())
  const filter = new FilterModel(memory())
  return { nodes, forest, selection, filter }
}

test('no hidden agents while everything is ticked and the filter shows agents', () => {
  const { nodes, selection, filter } = vault()
  const hidden = hiddenAgents(nodes, filter, selection)
  assert.deepEqual(hidden.keys, [])
  assert.equal(shouldShow(hidden, new Set()), false)
})

test('unticking Realm global hides its live agents, not the ended one', () => {
  const { nodes, forest, selection, filter } = vault()
  selection.toggle(forest, 'rg')
  const hidden = hiddenAgents(nodes, filter, selection)
  assert.deepEqual(hidden.byTicks.sort(), ['s1', 's2', 'u1'])
  assert.deepEqual(hidden.byFilter, [])
  assert.deepEqual(agentRoots(forest, hidden.byTicks), ['Realm global'])
  assert.equal(hintText(hidden, ['Realm global']), '3 live agents hidden from the graph: unticked in the tree under Realm global.')
})

test('a partly ticked Realm global hides only the unticked agents', () => {
  const { nodes, forest, selection, filter } = vault()
  selection.toggle(forest, 's2')
  assert.equal(selection.states(forest).get('rg'), 'mixed')
  const hidden = hiddenAgents(nodes, filter, selection)
  assert.deepEqual(hidden.keys, ['s2'])
  assert.match(hintText(hidden, agentRoots(forest, hidden.byTicks)), /^1 live agent hidden/)
})

test('ticks count only where the Tree ticks reach includes the graph', () => {
  const { nodes, forest, selection, filter } = vault()
  selection.toggle(forest, 'rg')
  selection.reach = 'tree'
  assert.deepEqual(hiddenAgents(nodes, filter, selection).keys, [])
})

test('Show agents ticks only the agents and keeps every other tick', () => {
  const { nodes, forest, selection, filter } = vault()
  selection.toggle(forest, 'rg')
  selection.toggle(forest, 't1')
  showAgents(hiddenAgents(nodes, filter, selection), filter, selection)
  for (const key of ['s1', 's2', 'u1']) assert.equal(selection.isOn(key), true)
  for (const key of ['rg', 'cg', 'fg', 'old', 't1']) assert.equal(selection.isOn(key), false)
  assert.equal(selection.states(forest).get('rg'), 'mixed')
  assert.deepEqual(hiddenAgents(nodes, filter, selection).keys, [])
})

test('Show agents leaves a saved selection: it shows as unsaved, and applying it hides the agents again', () => {
  const { nodes, forest, selection, filter } = vault()
  selection.toggle(forest, 'rg')
  selection.saveSet('memory off')
  showAgents(hiddenAgents(nodes, filter, selection), filter, selection)
  assert.equal(selection.active, null)
  assert.equal(selection.sets[0].off.includes('s1'), true)
  selection.applySet('memory off')
  assert.equal(hiddenAgents(nodes, filter, selection).keys.length, 3)
})

test('the filter hides agents by cell; Show agents turns on only those cells', () => {
  const { nodes, filter, selection } = vault()
  filter.set(['agent|new', 'subagent|new', 'fact|defined'], false)
  const hidden = hiddenAgents(nodes, filter, selection)
  assert.deepEqual(hidden.byFilter.sort(), ['s1', 's2', 'u1'])
  assert.deepEqual(hidden.cells.sort(), ['agent|new', 'subagent|new'])
  assert.equal(hintText(hidden, []), '3 live agents hidden from the graph: turned off in the filter.')
  assert.match(whyText(hidden), /turns on only their filter cells/)
  showAgents(hidden, filter, selection)
  assert.equal(filter.isOn('agent', 'new'), true)
  assert.equal(filter.isOn('fact', 'defined'), false)
})

test('ticks and filter together name both reasons', () => {
  const { nodes, forest, filter, selection } = vault()
  selection.toggle(forest, 's1')
  filter.set(['agent|new'], false)
  const hidden = hiddenAgents(nodes, filter, selection)
  assert.deepEqual(hidden.keys.sort(), ['s1', 's2', 'u1'])
  assert.match(hintText(hidden, agentRoots(forest, hidden.byTicks)), /unticked in the tree under Realm global, and turned off in the filter/)
})

test('a dismissed notice comes back only for a newly hidden agent', () => {
  const { nodes, forest, filter, selection } = vault()
  selection.toggle(forest, 's1')
  const dismissed = new Set(hiddenAgents(nodes, filter, selection).keys)
  assert.equal(shouldShow(hiddenAgents(nodes, filter, selection), dismissed), false)
  selection.toggle(forest, 's2')
  assert.equal(shouldShow(hiddenAgents(nodes, filter, selection), dismissed), true)
})
