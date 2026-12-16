// Agent setup (tram.graph/1.4): the worker's check of `producer.agents` (src/worker/agents.ts) and the Health tab's
// Setup section model (setup-model.js): fix commands, Windows and tm-route variants, missing fields, older exports,
// and that no path or other free text from the export reaches what the panel shows. Synthetic data only.
import { assert, test } from 'orca/testing'
import type { GraphDoc } from '../src/contract'
import { agentsState } from '../src/worker/agents'
import { demoGraph } from '../src/worker/demo'
// @ts-expect-error plain JS module without type declarations
import { checkLines, fixFor, rowText, setupModel, stepsLeft } from '../panel/tram/setup-model.js'
// @ts-expect-error plain JS module without type declarations
import { tabLabel, tabText } from '../panel/tram/health-model.js'

const doc = (producer: Record<string, unknown> | undefined, contract = 'tram.graph/1.4') => ({ contract, producer, generated: '2026-12-13T10:00:00Z',
  scope: { realms: null, archived: false }, realms: [], nodes: [], edges: [], stats: { nodes: 0, edges: 0, unresolved: 0, ms: 0 }, warnings: [] }) as unknown as GraphDoc

const codex = (checks: unknown[], extra: Record<string, unknown> = {}) => ({ client: 'codex', detected: ['cli'], last_seen: '2026-12-13T09:55:00Z', checks, ...extra })
const READY = { client: 'claude-code', detected: ['config'], last_seen: null, checks: [{ id: 'mcp', status: 'ok' }, { id: 'hook_trust', status: 'n/a' }] }
const TWO_LEFT = codex([
  { id: 'mcp', status: 'ok' },
  { id: 'hooks', status: 'outdated', detail: 'tm_missing', fix: 'codex.hooks' },
  { id: 'hook_trust', status: 'missing', detail: 'untrusted', fix: 'codex.trust' }
])

test('older exports: no producer.agents hides the section; null means TaskMem\'s check failed', () => {
  assert.equal(agentsState(doc({ host: 'h', tool_lease_hook: true }, 'tram.graph/1.3')), undefined)
  assert.equal(agentsState(doc(undefined, 'tram.graph/1.3')), undefined)
  assert.equal(setupModel(undefined), null)
  const failed = agentsState(doc({ os: 'linux', agents: null }))
  assert.deepEqual(failed, { os: 'linux', route: false, host: '', failed: true, list: [] })
  assert.equal(setupModel(failed).failed, true)
  assert.equal(stepsLeft(failed), 0)
})

test('agentsState keeps known clients with a detection reason, drops bad checks, fixes on ok checks and unknown os', () => {
  const view = agentsState(doc({ os: 'plan9', agents: [
    READY, TWO_LEFT,
    { client: 'antigravity', detected: [], checks: [] },
    { client: 'some-editor', detected: ['cli'], checks: [] },
    codex([{ id: 'mcp', status: 'missing' }]),  // a second codex entry: the first wins
    null, 'x'
  ] }))!
  assert.equal(view.os, null)
  assert.deepEqual(view.list.map((a) => a.client), ['claude-code', 'codex'])
  const withJunk = agentsState(doc({ agents: [codex([
    { id: 'mcp', status: 'ok', fix: 'codex.mcp' }, { id: 'hooks', status: 'broken' }, { id: '/etc/x', status: 'ok' },
    { id: 'skill', status: 'missing', detail: 'C:\\Users\\me', fix: 'rm -rf /' }, { status: 'ok' }
  ], { last_seen: 'yesterday' })] }))!
  assert.deepEqual(withJunk.list[0].checks, [{ id: 'mcp', status: 'ok' }, { id: 'skill', status: 'missing' }])
  assert.equal(withJunk.list[0].last_seen, null)
})

test('privacy: paths, commands and hashes in the export never reach the view or the rendered text', () => {
  const leaky = { os: 'linux', host: '/home/me', agents: [codex([
    { id: 'hooks', status: 'outdated', detail: '/home/me/.codex/hooks.json', fix: 'codex.hooks' },
    { id: 'mcp', status: 'missing', detail: 'TASKMEM_VAULT=/home/me/vault', fix: 'sh -c "x"' },
    { id: 'hook_trust', status: 'outdated', detail: 'sha256:abc', fix: 'codex.trust' }
  ], { detected: ['cli', '/usr/bin/codex'], path: '/home/me', command: 'tm' })] }
  const view = agentsState(doc(leaky), { remote: true })
  const model = setupModel(view)
  const text = JSON.stringify({ view, model, row: rowText(view!.list[0]) })
  for (const bad of ['/home', '\\\\', 'sha256', 'TASKMEM_VAULT', 'sh -c', '.json']) assert.ok(!text.includes(bad), `${bad} leaked: ${text}`)
  assert.equal(view!.host, '')  // not a host name, so not shown
})

test('rows: "ready" or "N steps left", steps first; open rows list failing then unknown checks', () => {
  const view = agentsState(doc({ os: 'linux', agents: [READY, TWO_LEFT] }))
  const model = setupModel(view)
  assert.deepEqual(model.rows.map((r: { text: string }) => r.text), ['Codex — 2 steps left', 'Claude Code — ready'])
  assert.equal(stepsLeft(view), 2)
  assert.equal(rowText({ client: 'codex', checks: [{ id: 'mcp', status: 'missing', fix: 'codex.mcp' }] }), 'Codex — 1 step left')
  const lines = checkLines(codex([{ id: 'skill', status: 'unknown' }, { id: 'hooks', status: 'outdated', detail: 'tm_missing', fix: 'codex.hooks' },
    { id: 'mcp', status: 'missing', fix: 'codex.mcp' }, { id: 'tool_lease', status: 'ok' }]), { os: 'linux' })
  assert.deepEqual(lines.map((l: { label: string }) => l.label), ['MCP server', 'Session hooks', 'Skill'])
  assert.equal(lines[1].text, 'outdated: the hook\'s tm command no longer exists')
  assert.equal(lines[2].text, 'TaskMem could not check this')
  assert.equal(lines[2].fix, null)
  assert.equal(setupModel(agentsState(doc({ agents: [] }))), null)  // nothing detected: hidden
  const codexLines = setupModel(agentsState(doc({ agents: [TWO_LEFT] }))).rows[0].lines
  assert.deepEqual(codexLines.map((l: { id: string }) => l.id), ['hooks', 'hook_trust'])  // reinstalled hooks need a new trust
})

test('fix table: path-free TaskMem commands, the Codex trust step, the Antigravity installer, unknown ids ask TaskMem', () => {
  assert.deepEqual(fixFor('claude.hooks', { os: 'linux' }), { kind: 'cmd', text: 'tm hooks install --client claude' })
  assert.equal(fixFor('claude.tool_lease').text, 'tm hooks install --tool-lease')
  assert.equal(fixFor('claude.mcp').text, 'tm doctor --agents --fix-hint claude.mcp')
  assert.equal(fixFor('codex.hooks').text, 'tm hooks install --client codex')
  assert.equal(fixFor('codex.mcp').text, 'tm doctor --agents --fix-hint codex.mcp')
  assert.equal(fixFor('claude.skill').text, 'tm hooks install --client claude --no-hooks')
  assert.equal(fixFor('codex.skill').text, 'tm hooks install --client codex --no-hooks')
  const trust = fixFor('codex.trust')
  assert.equal(trust.kind, 'step')
  assert.match(trust.text, /run \/hooks/)
  for (const id of ['agy.mcp', 'agy.hooks', 'agy.skill']) {
    assert.deepEqual(fixFor(id, { os: 'linux' }), { kind: 'cmd', text: 'tm hooks install --client antigravity' })
    assert.equal(fixFor(id, { os: 'windows', route: true }).text, 'tm hooks install --client antigravity')
  }
  assert.equal(fixFor('agy.future_check').text, 'tm doctor --agents --fix-hint agy.future_check')
  assert.equal(fixFor('rm -rf /'), null)
  assert.equal(fixFor(undefined), null)
})

test('Windows with tm-route: Claude\'s MCP server and hooks come from tm-route install-claude', () => {
  const win = { os: 'windows', route: true }
  assert.equal(fixFor('claude.hooks', win).text, 'tm-route install-claude')
  assert.equal(fixFor('claude.mcp', win).text, 'tm-route install-claude')
  assert.equal(fixFor('claude.tool_lease', win).text, 'tm hooks install --tool-lease')
  assert.equal(fixFor('codex.hooks', win).text, 'tm hooks install --client codex')
  assert.equal(fixFor('claude.hooks', { os: 'windows', route: false }).text, 'tm hooks install --client claude')
  assert.equal(fixFor('claude.hooks', { os: 'linux', route: true }).text, 'tm hooks install --client claude')
  const view = agentsState(doc({ os: 'windows', agents: [{ client: 'claude-code', detected: ['cli'], checks: [
    { id: 'hooks', status: 'missing', fix: 'claude.hooks' }] }] }), { route: true })
  assert.equal(setupModel(view).rows[0].lines[0].fix.text, 'tm-route install-claude')
})

test('an export read over SSH names the host to run the commands on', () => {
  const p = { os: 'linux', host: 'vault-box', agents: [TWO_LEFT] }
  assert.equal(setupModel(agentsState(doc(p))).note, null)
  assert.equal(setupModel(agentsState(doc(p), { remote: true })).note, 'Checked on vault-box: run these commands there.')
})

test('the Health tab counts facts with warnings plus setup steps, and names both', () => {
  assert.equal(tabText({ facts: 3, warn: 3 }, 2), 'Health 5')
  assert.equal(tabText({ facts: 0, warn: 0 }, 0), 'Health')
  assert.equal(tabLabel({ facts: 3, warn: 3 }, 2), 'Memory health, 2 setup steps, 3 facts to fix')
  assert.equal(tabLabel({ facts: 0, warn: 0 }, 1), 'Memory health, 1 setup step')
  assert.equal(tabLabel({ facts: 0, warn: 0 }), 'Memory health')
})

test('the demo shows one ready agent and one with 2 steps left', () => {
  const model = setupModel(agentsState(demoGraph(new Date('2026-12-13T08:00:00Z'))))
  assert.deepEqual(model.rows.map((r: { text: string }) => r.text), ['Codex — 2 steps left', 'Claude Code — ready'])
})
