// The memory health list model (health-model.js): grouping by problem type, order, search, counts,
// the scope line and the tab text. Synthetic data only (test/fixtures/graph.json, tools/make-fixture.mjs).
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assert, test } from 'orca/testing'
// @ts-expect-error plain JS module without type declarations
import { codeInfo, HEALTH_CODES, healthCounts, healthGroups, healthScope, problemsOf, tabText } from '../panel/tram/health-model.js'

type Node = Record<string, any>
const here = dirname(fileURLToPath(import.meta.url))
const fixture = () => JSON.parse(readFileSync(join(here, 'fixtures/graph.json'), 'utf8')) as { nodes: Node[]; stats: Node }

const fact = (key: string, title: string, health?: Node[]): Node => ({ key, kind: 'fact', state: 'active', title, realm: 'alpha', ...(health ? { health } : {}) })
const p = (code: string, severity = 'warning', target = 'x', detail = `${code} detail`) => ({ code, severity, target, detail })

test('groups facts by problem type, warnings first, review items and unknown codes last', () => {
  const nodes = [
    fact('f1', 'Beta', [p('closed_target', 'info'), p('dead_link')]),
    fact('f2', 'Alpha', [p('dead_link'), p('dead_link', 'warning', 'y')]),
    fact('f3', 'Gamma', [p('brand_new')]),
    fact('f4', 'Clean')
  ]
  const groups = healthGroups(nodes)
  assert.deepEqual(groups.map((g: Node) => g.code), ['dead_link', 'closed_target', 'brand_new'])
  assert.deepEqual(groups[0].rows.map((r: Node) => r.node.title), ['Alpha', 'Beta'])
  assert.equal(groups[0].rows[0].problems.length, 2)
  assert.equal(groups[0].info, false)
  assert.equal(groups[1].info, true)
  assert.equal(groups[2].label, 'brand new')
  assert.equal(codeInfo('missing_path').label, 'Missing files')
  assert.equal(HEALTH_CODES.length, 5)
})

test('search matches title, key, target or detail', () => {
  const nodes = [fact('f1', 'Paths', [p('missing_path', 'warning', '/home/demo/x.txt')]), fact('f2', 'Links', [p('dead_link')])]
  assert.deepEqual(healthGroups(nodes, { query: 'DEMO/x' }).map((g: Node) => g.code), ['missing_path'])
  assert.deepEqual(healthGroups(nodes, { query: 'links' }).map((g: Node) => g.code), ['dead_link'])
  assert.deepEqual(healthGroups(nodes, { query: 'nothing' }), [])
})

test('malformed health values are ignored', () => {
  assert.deepEqual(problemsOf({ health: 'bad' }), [])
  assert.deepEqual(problemsOf({ health: [null, { severity: 'warning' }, p('dead_link')] }).map((x: Node) => x.code), ['dead_link'])
  assert.deepEqual(problemsOf(undefined), [])
})

test('counts, tab text and the scope line', () => {
  const nodes = [fact('f1', 'A', [p('closed_target', 'info')]), fact('f2', 'B', [p('dead_link')]), fact('f3', 'C')]
  const counts = healthCounts(nodes)
  assert.deepEqual(counts, { facts: 2, warn: 1 })
  assert.equal(tabText(counts), 'Health 1')
  assert.equal(tabText({ facts: 1, warn: 0 }), 'Health')
  const old = healthScope({ nodes: 3 }, counts)
  assert.equal(old.checked, false)
  assert.match(old.text, /tram\.graph\/1\.2/)
  const now = healthScope({ health: { facts: 3, unchecked_paths: 1 } }, counts)
  assert.equal(now.checked, true)
  assert.match(now.text, /3 active facts checked, 2 to review; 1 path on another machine not checked/)
  assert.match(healthScope({ health: { facts: 1, unchecked_paths: 0 } }, { facts: 0, warn: 0 }).text, /1 active fact checked, no problems found\./)
})

test('the synthetic fixture fills every problem type', () => {
  const { nodes, stats } = fixture()
  const groups = healthGroups(nodes)
  assert.deepEqual(groups.map((g: Node) => g.code).sort(), HEALTH_CODES.map((c: Node) => c.id).sort())
  assert.equal(healthCounts(nodes).facts, stats.health.flagged)
})
