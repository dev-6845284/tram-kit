// The graph contract reader: tram.graph/1, 1.1 (host), 1.2 (health) and 1.3 (task claims), the reserved tram.graph/2 and versions it must refuse.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assert, test } from 'orca/testing'
import { checkDoc, CONTRACT, parseContract, SUPPORTED_MAJORS } from '../src/contract'

const here = dirname(fileURLToPath(import.meta.url))
const fixture = () => JSON.parse(readFileSync(join(here, 'fixtures/graph.json'), 'utf8')) as Record<string, unknown>

test('parses tram.graph contract strings', () => {
  assert.deepEqual(parseContract('tram.graph/1'), { major: 1, minor: 0 })
  assert.deepEqual(parseContract('tram.graph/1.1'), { major: 1, minor: 1 })
  assert.deepEqual(parseContract('tram.graph/2.3'), { major: 2, minor: 3 })
  assert.equal(parseContract('tram.graph/'), null)
  assert.equal(parseContract('taskmem.contract/1.1'), null)
  assert.equal(parseContract(1), null)
  assert.deepEqual([...SUPPORTED_MAJORS], [1, 2])
})

/** The fixture as a tram.graph/1 export: no producer, no `host` on any node. */
function oneZero(): Record<string, unknown> {
  const { producer: _p, nodes, ...rest } = fixture()
  const plain = (nodes as Record<string, unknown>[]).map(({ host: _h, ...node }) => node)
  return { ...rest, contract: 'tram.graph/1', nodes: plain }
}

test('reads a tram.graph/1.2 document with host on session nodes and producer.host', () => {
  const doc = fixture()
  assert.equal(doc.contract, 'tram.graph/1.2')
  assert.equal(CONTRACT, 'tram.graph/1.4')
  const out = checkDoc(doc)
  assert.equal(out.contract, 'tram.graph/1.2')
  assert.equal(out.producer?.host, 'host-a')
  const hosts = out.nodes.filter((n) => n.host).map((n) => [n.kind, n.host])
  assert.ok(hosts.length > 0)
  assert.ok(hosts.every(([kind, host]) => (kind === 'session' || kind === 'sub') && /^host-[ab]$/.test(host ?? '')))
  assert.ok(out.nodes.some((n) => n.kind === 'sub' && n.agent_type === 'general-purpose'))
  // An agent whose hooks wrote no host (older hooks) is still a plain session node.
  assert.ok(out.nodes.some((n) => n.kind === 'session' && !n.host))
})

test('reads a tram.graph/1 document unchanged, unknown fields and minor versions included', () => {
  const doc = oneZero()
  const out = checkDoc({ ...doc, producer: { taskmem: '0.1.0', contract: 'taskmem.contract/1.1', vault_version: 1 } })
  assert.equal(out.contract, 'tram.graph/1')
  assert.ok(out.nodes.every((n) => n.host === undefined))
  assert.equal(out.producer?.host, undefined)
  assert.equal(checkDoc(doc).producer, undefined)
  assert.deepEqual(out.stats, doc.stats)
  assert.deepEqual(out.warnings, doc.warnings)
  assert.equal(out.producer?.vault_version, 1)
  assert.equal(checkDoc({ ...doc, contract: 'tram.graph/1.4', future: { x: 1 } }).nodes.length, out.nodes.length)
})

test('reads a tram.graph/2 document and fills the blocks it may leave out', () => {
  const { scope: _s, stats: _st, warnings: _w, realms: _r, ...rest } = fixture()
  const nodes = rest.nodes as { realm: string | null }[]
  const out = checkDoc({ ...rest, contract: 'tram.graph/2', producer: { taskmem: '0.2.0', vault_version: 2 } })
  assert.deepEqual(out.scope, { realms: null, archived: false })
  assert.equal(out.stats.nodes, nodes.length)
  assert.deepEqual(out.warnings, [])
  assert.deepEqual(out.realms, [...new Set(nodes.map((n) => n.realm).filter(Boolean))].sort())
})

test('a newer unknown major says to update TRAM Kit, an older one to update TaskMem', () => {
  const doc = fixture()
  assert.throws(() => checkDoc({ ...doc, contract: 'tram.graph/3' }), /tram\.graph\/3, newer than this TRAM Kit reads \(tram\.graph\/1-2\): update TRAM Kit/)
  assert.throws(() => checkDoc({ ...doc, contract: 'tram.graph/0' }), /older than this TRAM Kit reads.*update TaskMem/)
  assert.throws(() => checkDoc({ ...doc, contract: 'other/1' }), /unsupported contract: other\/1/)
  assert.throws(() => checkDoc({ contract: 'tram.graph/2' }), /no nodes or edges/)
  assert.throws(() => checkDoc(null), /no JSON object/)
})

test('tram.graph/1.2 health: problems on active facts only, counted in stats.health', () => {
  const out = checkDoc(fixture())
  const flagged = out.nodes.filter((n) => n.health)
  assert.ok(flagged.length > 0)
  assert.ok(flagged.every((n) => n.kind === 'fact' && n.state === 'active'))
  assert.ok(flagged.every((n) => n.health!.every((p) => typeof p.code === 'string' && typeof p.detail === 'string')))
  assert.equal(out.stats.health?.flagged, flagged.length)
  assert.equal(out.stats.health?.problems, flagged.reduce((sum, n) => sum + n.health!.length, 0))
  // A 1.1 export (no health anywhere) still reads.
  const { stats, nodes, ...rest } = fixture() as { stats: Record<string, unknown>; nodes: Record<string, unknown>[] }
  const old = checkDoc({ ...rest, contract: 'tram.graph/1.1', stats: { ...stats, health: undefined },
    nodes: nodes.map(({ health: _h, ...n }) => n) })
  assert.ok(!old.nodes.some((n) => n.health) && !old.stats.health)
})

test('tram.graph/1.3 task claims pass through as optional fields', () => {
  const doc = fixture()
  const nodes = doc.nodes as Record<string, unknown>[]
  const task = nodes.find((n) => n.kind === 'task') as Record<string, unknown>
  Object.assign(task, { holder: 's1', holders: ['s1', 's2'], holder_active: '2026-12-13T08:00:00Z', lease_until: '2026-12-13T08:30:00Z', reserved_until: '2026-12-13T08:10:00Z' })
  const out = checkDoc({ ...doc, contract: 'tram.graph/1.3' })
  const got = out.nodes.find((n) => n.key === task.key)
  assert.equal(got?.holder, 's1')
  assert.deepEqual(got?.holders, ['s1', 's2'])
  assert.equal(got?.lease_until, '2026-12-13T08:30:00Z')
  assert.equal(got?.reserved_until, '2026-12-13T08:10:00Z')
})
