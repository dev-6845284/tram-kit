// Realm global always selected (tree-model.js Selection pin, agent-hint-model.js pinnedKeys): while
// on, untick-all, unticking a parent and saved selections leave Realm global and its live agents
// ticked; saved sets keep only what the user ticked. Synthetic data only.
import { assert, test } from 'orca/testing'
// @ts-expect-error plain JS module without type declarations
import { hiddenAgents, pinnedKeys, whyText } from '../panel/tram/agent-hint-model.js'
// @ts-expect-error plain JS module without type declarations
import { annotate } from '../panel/tram/stages.js'
// @ts-expect-error plain JS module without type declarations
import { Forest, Selection } from '../panel/tram/tree-model.js'
// @ts-expect-error plain JS module without type declarations
import { FilterModel } from '../panel/tram/filter.js'

type Node = Record<string, any>
const memory = () => {
  const data = new Map<string, unknown>()
  return { data, get: async (k: string) => data.get(k) ?? null, set: async (k: string, v: unknown) => void data.set(k, v) }
}

function node(key: string, kind: string, extra: Node = {}): Node {
  return { key, kind, state: 'active', title: key, tree_parent: null, depth: 0, order: 0, path: `${key}.md`, archived: false, ...extra }
}

/** Realm global (memory, a live session with a sub, an ended session), realm alpha with a task held by a live global session. */
function vault(storage = memory()) {
  const nodes = [
    node('rg', 'realm', { realm: 'global', title: 'Realm global' }),
    node('cg', 'core', { realm: 'global', tree_parent: 'rg' }),
    node('s1', 'session', { realm: 'global', state: 'live', tree_parent: 'rg' }),
    node('u1', 'sub', { realm: 'global', state: 'live', tree_parent: 's1' }),
    node('old', 'session', { realm: 'global', state: 'ended', ended: '2026-12-01', tree_parent: 'rg' }),
    node('ra', 'realm', { realm: 'alpha', title: 'Realm alpha' }),
    node('t1', 'task', { realm: 'alpha', state: 'todo', tree_parent: 'ra' }),
    node('s2', 'session', { realm: 'global', state: 'live', tree_parent: 't1' }),
    node('s3', 'session', { realm: 'alpha', state: 'live', tree_parent: 't1' })
  ]
  annotate(nodes, [])
  const forest = new Forest(nodes)
  const selection = new Selection(storage)
  selection.pinned = pinnedKeys(forest)
  return { nodes, forest, selection, filter: new FilterModel(memory()), storage }
}

test('pinnedKeys: the Realm global row and its live agents, also one holding a task elsewhere', () => {
  const { forest } = vault()
  assert.deepEqual([...pinnedKeys(forest)].sort(), ['rg', 's1', 's2', 'u1'])
  assert.equal(pinnedKeys(new Forest([node('ra', 'realm', { realm: 'alpha' })])).size, 0)
})

test('pin on by default: untick everything leaves Realm global and its agents ticked', () => {
  const { forest, selection } = vault()
  assert.equal(selection.pinGlobal, true)
  selection.setAll(forest, false)
  for (const key of ['rg', 's1', 'u1', 's2']) assert.equal(selection.isOn(key), true, key)
  for (const key of ['cg', 'old', 'ra', 't1', 's3']) assert.equal(selection.isOn(key), false, key)
  assert.equal(selection.off.has('rg'), true)  // what the user did is kept; the pin is on top
})

test('pin off: untick everything unticks Realm global too', () => {
  const { forest, selection } = vault()
  selection.pinGlobal = false
  selection.setAll(forest, false)
  for (const key of ['rg', 's1', 'u1', 's2']) assert.equal(selection.isOn(key), false, key)
})

test('unticking Realm global or a task above an agent keeps the pinned rows ticked', () => {
  const { forest, selection } = vault()
  selection.toggle(forest, 'rg')
  selection.toggle(forest, 'ra')
  assert.equal(selection.isOn('rg'), true)
  assert.equal(selection.isOn('cg'), false)
  assert.equal(selection.isOn('s2'), true)
  assert.equal(selection.isOn('t1'), false)
  assert.equal(selection.states(forest).get('rg'), 'mixed')
})

test('applying a saved set with Realm global off: the set keeps it off, the pin shows it ticked', () => {
  const { forest, selection } = vault()
  selection.pinGlobal = false
  selection.setAll(forest, false)
  selection.saveSet('nothing')
  selection.setAll(forest, true)
  selection.pinGlobal = true
  assert.equal(selection.applySet('nothing'), true)
  assert.equal(selection.isOn('rg'), true)
  assert.equal(selection.isOn('s2'), true)
  assert.equal(selection.sets[0].off.includes('rg'), true)
  assert.equal(selection.active, 'nothing')
  selection.pinGlobal = false
  assert.equal(selection.isOn('rg'), false)
})

test('agent hint: pinned agents are never hidden by ticks; another realm\'s agent still is', () => {
  const { nodes, forest, selection, filter } = vault()
  selection.setAll(forest, false)
  const hidden = hiddenAgents(nodes, filter, selection)
  assert.deepEqual(hidden.byTicks, ['s3'])
  assert.match(whyText(hidden, true), /Realm global always selected keeps/)
  assert.doesNotMatch(whyText(hidden, false), /always selected/)
})

test('the toggle persists with the selection; a missing value means on', async () => {
  const storage = memory()
  const first = vault(storage).selection
  assert.equal((await new Selection(storage).load()).pinGlobal, true)
  first.pinGlobal = false
  await first.save()
  assert.equal((storage.data.get('selection') as Node).pinGlobal, false)
  assert.equal((await new Selection(storage).load()).pinGlobal, false)
})
