// Demo mode (src/worker/demo.ts): the synthetic graph is well formed, marked as demo and stable.
// Plain checks, so CI runs them too; the worker-mount checks are in demo-worker.test.ts.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assert, test } from 'orca/testing'
import { checkDoc, type GraphDoc } from '../contract'
import { DEMO_AGENTS, demoGraph, demoNote } from './demo'

const here = dirname(fileURLToPath(import.meta.url))
const FIXTURE = JSON.parse(readFileSync(join(here, '../../test/fixtures/graph.json'), 'utf8')) as GraphDoc

test('demo graph: a valid tram.graph document, every key and realm marked demo, links resolve', () => {
  const doc = checkDoc(demoGraph(new Date('2026-12-13T08:00:00Z')))
  const keys = new Set(doc.nodes.map((n) => n.key))
  assert.equal(keys.size, doc.nodes.length, 'keys are unique')
  assert.ok(doc.nodes.length >= 30 && doc.nodes.length <= 80, `${doc.nodes.length} nodes`)
  assert.deepEqual(doc.realms, ['demo'])
  for (const node of doc.nodes) {
    assert.ok(node.key.startsWith('demo-'), node.key)
    assert.equal(node.realm, 'demo')
    if (node.tree_parent) assert.ok(keys.has(node.tree_parent), `${node.key} parent ${node.tree_parent}`)
  }
  for (const edge of doc.edges) assert.ok(keys.has(edge.source) && keys.has(edge.target), `${edge.source} -> ${edge.target}`)
  for (const kind of ['realm', 'core', 'trunk', 'branch', 'fact', 'summary', 'project', 'wave', 'task', 'session', 'sub']) {
    assert.ok(doc.nodes.some((n) => n.kind === kind), `has a ${kind}`)
  }
  const sessions = doc.nodes.filter((n) => n.kind === 'session').map((n) => n.session_id)
  assert.deepEqual(sessions.sort(), Object.keys(DEMO_AGENTS).sort())
  const fixtureKeys = new Set(FIXTURE.nodes.map((n) => n.key))
  assert.ok(doc.nodes.every((n) => !fixtureKeys.has(n.key)))
})

test('demo graph: tram.graph/1.4 with memory health, so the Health tab has rows in the demo', () => {
  const doc = demoGraph()
  assert.equal(doc.contract, 'tram.graph/1.4')
  const flagged = doc.nodes.filter((n) => n.health?.length)
  assert.ok(flagged.length >= 1 && flagged.every((n) => n.kind === 'fact'))
  const keys = new Set(doc.nodes.map((n) => n.key))
  for (const n of flagged) for (const p of n.health ?? []) if (p.code === 'closed_target') assert.ok(keys.has(p.target), p.target)
  const h = doc.stats.health
  assert.equal(h?.flagged, flagged.length)
  assert.equal(h?.problems, flagged.reduce((sum, n) => sum + (n.health?.length ?? 0), 0))
  assert.equal(h?.facts, doc.nodes.filter((n) => n.kind === 'fact').length)
})

test('demo graph: the same every time except generated; notes say they are demo data', () => {
  const a = demoGraph(new Date('2026-12-13T08:00:00Z'))
  const b = demoGraph(new Date('2026-12-13T08:00:00Z'))
  assert.deepEqual(a, b)
  const note = demoNote(a.nodes.find((n) => n.kind === 'task')!)
  assert.match(note.body, /^> \*\*Demo data\.\*\* This note is synthetic/)
  assert.match(note.front, /demo: true/)
})

test('demo graph: task claims follow now, so the note reads who holds a task and when its lease ends', () => {
  const now = new Date('2026-12-13T08:00:00Z')
  const doc = demoGraph(now)
  const keys = new Set(doc.nodes.map((n) => n.key))
  const held = doc.nodes.filter((n) => n.holder)
  assert.equal(held.length, 2)
  for (const n of held) {
    assert.equal(n.kind, 'task')
    assert.ok(keys.has(n.holder ?? ''), n.holder)
    for (const h of n.holders ?? []) assert.ok(keys.has(h), h)
    assert.ok(Date.parse(n.lease_until ?? '') > now.getTime() && Date.parse(n.holder_active ?? '') < now.getTime())
  }
  const reserved = doc.nodes.filter((n) => n.reserved_until)
  assert.equal(reserved.length, 1)
  assert.ok(!reserved[0].holder && Date.parse(reserved[0].reserved_until ?? '') > now.getTime())
})
