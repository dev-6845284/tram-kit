// The Health tab as a launch-control checklist (launch-model.js, launch-checks.js, launch-fixes.js): grouping,
// lights, the overall verdict, search, and the "what this means / how to fix" words. Synthetic data only.
import { assert, test } from 'orca/testing'
import type { GraphDoc } from '../src/contract'
import { producerState } from '../src/worker/producer'
// @ts-expect-error plain JS module without type declarations
import { checkLabel, groupLabel, launchModel, searchChecks, tally, verdictOf, worst } from '../panel/tram/launch-model.js'
// @ts-expect-error plain JS module without type declarations
import { agentChecks, graphVersion, memoryChecks, vaultChecks } from '../panel/tram/launch-checks.js'
// @ts-expect-error plain JS module without type declarations
import { MEMORY, splitWords } from '../panel/tram/launch-fixes.js'

type Any = Record<string, any>
const NOW = new Date('2026-12-14T12:00:00Z')
const fact = (key: string, title: string, health?: Any[]): Any => ({ key, kind: 'fact', state: 'active', title, realm: 'alpha', ...(health ? { health } : {}) })
const p = (code: string, severity = 'warning', target = `/gone/${code}`) => ({ code, severity, target, detail: `${target} does not exist` })
const ok = (...ids: string[]) => ids.map((id) => ({ id, status: 'ok' }))
const agents = (list: Any[], extra: Any = {}) => ({ os: 'linux', route: false, host: '', failed: false, list, ...extra })
const READY = [
  { client: 'claude-code', detected: ['cli'], last_seen: '2026-12-14T11:00:00Z', checks: ok('mcp', 'hooks', 'skill') },
  { client: 'codex', detected: ['cli'], last_seen: '2026-12-13T18:00:00Z', checks: ok('mcp', 'hooks', 'hook_trust') },
  { client: 'antigravity', detected: ['config'], last_seen: null, checks: ok('mcp') }
]
const HEALTH = { facts: 3, flagged: 0, problems: 0, by_code: {}, unchecked_paths: 0 }
const clean = (extra: Any = {}): Any => ({
  phase: 'ready', tmPath: '/x/tm', vault: '/x', sshHost: '', mode: 'auto', source: 'local', warnings: [],
  stats: { nodes: 3, edges: 0, unresolved: 0, ms: 1, health: HEALTH }, producer: { contract: 'tram.graph/1.4', taskmem: '1.0.0' },
  agents: agents(READY), ...extra
})
const byId = (model: Any) => new Map(model.groups.flatMap((g: Any) => g.checks).map((c: Any) => [c.id, c]))

test('all checks pass: GO, every group closed (no problem) with a full go count', () => {
  const model = launchModel({ nodes: [fact('f1', 'A')], status: clean(), now: NOW })
  assert.deepEqual(model.groups.map((g: Any) => g.id), ['agents', 'vault', 'memory'])
  assert.deepEqual(model.groups.map((g: Any) => g.name), ['Agents', 'Vault & source', 'Memory'])
  assert.equal(model.verdict.word, 'GO')
  assert.equal(model.verdict.light, 'go')
  const total = model.groups.reduce((n: number, g: Any) => n + g.total, 0)
  assert.equal(model.verdict.text, `GO — all ${total} checks pass`)
  for (const g of model.groups) {
    assert.equal(g.problem, false)
    assert.equal(g.go, g.total)
    assert.equal(g.light, 'go')
  }
  const ids = [...byId(model).keys()]
  assert.deepEqual(ids.slice(0, 3), ['agent:claude-code', 'agent:codex', 'agent:antigravity'])
  assert.ok(['taskmem', 'graph', 'shown', 'split', 'export', 'health', 'memory:missing_path', 'memory:dead_link'].every((id) => ids.includes(id)))
})

test('failures: missing files, an agent not set up and a vault split give HOLD, with each problem group open', () => {
  const codex = { client: 'codex', detected: ['cli'], last_seen: null, checks: [...ok('mcp'), { id: 'hooks', status: 'missing', fix: 'codex.hooks' }] }
  const nodes = [fact('f1', 'Paths', [p('missing_path'), p('missing_path', 'warning', '/b')]), fact('f2', 'Closed', [p('closed_target', 'info')]), fact('f3', 'Fine')]
  const status = clean({ agents: agents([READY[0], codex]), split: { level: 'warning', text: '1 agent writes to another vault' } })
  const model = launchModel({ nodes, status, now: NOW })
  const c = byId(model)
  assert.equal(c.get('agent:codex').light, 'nogo')
  assert.equal(c.get('agent:codex').value, '1 step')
  assert.equal(c.get('split').light, 'nogo')
  assert.equal(c.get('memory:missing_path').light, 'warn')
  assert.equal(c.get('memory:missing_path').value, '1 missing')
  assert.equal(c.get('memory:missing_path').facts[0].problems.length, 2)
  assert.equal(c.get('memory:closed_target').light, 'info')
  assert.equal(c.get('memory:dead_link').value, 'none')
  assert.equal(model.verdict.word, 'HOLD')
  assert.equal(model.verdict.light, 'nogo')
  assert.equal(model.verdict.text, 'HOLD — 3 need attention, 1 to review')
  const [ag, vault, memory] = model.groups
  assert.deepEqual([ag.problem, vault.problem, memory.problem], [true, true, true])
  assert.equal(`${ag.go}/${ag.total}`, '1/2')
  assert.equal(memory.light, 'warn')
  assert.equal(groupLabel(memory), `Memory: ${memory.go} of ${memory.total} go, 1 needs attention, 1 to review`)
  assert.equal(checkLabel(c.get('memory:missing_path')), 'Missing files, needs attention, 1 missing')
})

test('verdict wording, light ranking and tallies', () => {
  assert.equal(worst(['go', 'info', 'unknown']), 'unknown')
  assert.equal(worst(['warn', 'nogo', 'go']), 'nogo')
  assert.equal(worst([]), 'go')
  const c = (light: string) => ({ light })
  assert.equal(verdictOf([c('go'), c('unknown')]).text, 'GO — 1 of 2 checks pass, 1 not checked')
  assert.equal(verdictOf([c('go'), c('info')]).text, 'GO — all 2 checks pass, 1 to review')
  assert.equal(verdictOf([c('go')]).text, 'GO — all 1 check passes')
  assert.equal(verdictOf([c('warn'), c('go')]).text, 'HOLD — 1 needs attention')
  assert.equal(verdictOf([c('warn'), c('go')]).light, 'warn')
  assert.deepEqual(tally([c('go'), c('info'), c('warn'), c('nogo'), c('unknown')]), { go: 2, attention: 2, review: 1, unchecked: 1, total: 5 })
})

test('agents: older TaskMem, a failed check and no client each give one row with a fix', () => {
  const [old] = agentChecks(undefined, NOW)
  assert.equal(old.light, 'unknown')
  assert.match(old.means, /tram\.graph\/1\.4/)
  const [failed] = agentChecks(agents([], { failed: true }), NOW)
  assert.equal(failed.value, 'check failed')
  assert.equal(failed.fix[0].cmd, 'tm doctor --agents')
  const [none] = agentChecks(agents([]), NOW)
  assert.equal(none.light, 'warn')
  assert.equal(none.fix[0].cmd, 'tm hooks install --client claude')
})

test('agents: an unready client explains itself and lists each fix (commands from setup-model.js)', () => {
  const codex = { client: 'codex', detected: ['cli'], last_seen: '2026-12-14T10:00:00Z', checks: [
    { id: 'hooks', status: 'outdated', detail: 'tm_missing', fix: 'codex.hooks' }, { id: 'hook_trust', status: 'missing', detail: 'untrusted', fix: 'codex.trust' }] }
  const [row] = agentChecks(agents([codex]), NOW)
  assert.equal(row.name, 'Codex')
  assert.equal(row.light, 'nogo')
  assert.match(row.means, /Codex is missing part of TaskMem's setup/)
  assert.deepEqual(row.fix.map((s: Any) => s.cmd ?? null), ['tm hooks install --client codex', null])
  assert.match(row.fix[1].text, /run \/hooks.*new Codex session/)
  const hooksOnly = agentChecks(agents([{ ...codex, checks: [codex.checks[0]] }]), NOW)[0]
  assert.match(hooksOnly.fix[1].text, /Then start a new Codex session/)
  assert.equal(row.lines[0].text, 'Last seen 2 h ago.')
  const outdated = { ...codex, checks: [codex.checks[0]] }
  assert.equal(agentChecks(agents([outdated]), NOW)[0].light, 'warn')
  const ready = agentChecks(agents(READY), NOW)
  assert.deepEqual(ready.map((r: Any) => [r.name, r.light, r.value]), [['Claude Code', 'go', 'ready'], ['Codex', 'go', 'ready'], ['Antigravity', 'go', 'ready']])
  assert.equal(ready[0].means, undefined)
})

test('vault & source: split levels, graph format, demo data and export warnings', () => {
  const ids = (s: Any) => new Map(vaultChecks(s).map((c: Any) => [c.id, c]))
  const notice = ids(clean({ split: { level: 'notice', text: 'New agents go elsewhere' }, source: 'remote', sshHost: 'me@box' })).get('split')
  assert.equal(notice.light, 'warn')
  assert.equal(notice.fix[1].cmd, 'tm-route mode remote')
  assert.equal(splitWords('warning', 'local').fix[1].cmd, 'tm-route mode local')
  const old = ids(clean({ producer: { contract: 'tram.graph/1.2', taskmem: '' } }))
  assert.equal(old.get('graph').light, 'warn')
  assert.equal(old.get('graph').value, '1.2')
  assert.equal(old.get('taskmem').value, 'found')
  assert.equal(ids(clean({ producer: undefined })).get('graph').light, 'unknown')
  const demo = ids(clean({ demo: true }))
  assert.equal(demo.get('taskmem').light, 'info')
  assert.equal(demo.get('shown').value, 'demo data')
  const warned = ids(clean({ warnings: ['bad_frontmatter Projects/x.md'], stats: { unresolved: 2 } })).get('export')
  assert.equal(warned.light, 'warn')
  assert.equal(warned.value, '1 warning')
  assert.equal(warned.fix[0].cmd, 'tm validate')
  assert.deepEqual(graphVersion('tram.graph/2'), { major: 2, minor: 0 })
  assert.equal(graphVersion('nope'), null)
})

test('memory: every problem type is a row; unknown codes and other-machine paths too; older TaskMem says why', () => {
  const nodes = [fact('f1', 'A', [p('brand_new')])]
  const checks = memoryChecks(nodes, { health: { ...HEALTH, unchecked_paths: 3 } })
  assert.deepEqual(checks.map((c: Any) => c.id), ['health', 'memory:dead_link', 'memory:missing_path', 'memory:superseded_ref',
    'memory:duplicate', 'memory:closed_target', 'memory:brand_new', 'unchecked'])
  assert.equal(checks[0].value, '3 facts')
  assert.equal(checks[6].name, 'brand new')
  assert.equal(checks[6].fix[0].cmd, 'tm memory health')
  assert.equal(checks[7].light, 'info')
  assert.equal(checks[7].value, '3 paths')
  const [old] = memoryChecks(nodes, {})
  assert.equal(old.light, 'unknown')
  assert.match(old.means, /tram\.graph\/1\.2/)
  for (const [code, w] of Object.entries(MEMORY) as [string, Any][]) {
    assert.ok(w.name.split(' ').length <= 3, code)
    assert.ok(w.means.length > 20 && w.fix.length > 0, code)
  }
})

test('search narrows to matching checks and facts and opens the rows it matched', () => {
  const nodes = [fact('f1', 'Deploy notes', [p('missing_path')]), fact('f2', 'Other', [p('missing_path', 'warning', '/srv/data')])]
  const model = launchModel({ nodes, status: clean(), now: NOW })
  const hit = searchChecks(model.groups, '/srv')
  assert.equal(hit.length, 1)
  assert.equal(hit[0].id, 'memory')
  assert.equal(hit[0].checks.length, 1)
  assert.equal(hit[0].checks[0].matched, true)
  assert.deepEqual(hit[0].checks[0].facts.map((r: Any) => r.node.key), ['f2'])
  const byName = searchChecks(model.groups, 'codex')
  assert.deepEqual(byName.map((g: Any) => g.id), ['agents'])
  assert.equal(searchChecks(model.groups, '  ').length, 3)
  assert.equal(searchChecks(model.groups, 'zzz').length, 0)
})

test('producerState keeps only a well-formed contract and version', () => {
  const doc = (contract: string, taskmem: unknown) => ({ contract, producer: { taskmem } }) as unknown as GraphDoc
  assert.deepEqual(producerState(doc('tram.graph/1.4', '0.9.1')), { contract: 'tram.graph/1.4', taskmem: '0.9.1' })
  assert.deepEqual(producerState(doc('evil', '<b>x</b> /home/u')), { contract: '', taskmem: '' })
})
