// The Orca self-check (compat.ts) and OrcaContext's feature detection, against plain objects.
import { assert, test } from 'orca/testing'
import { checkCompat, describeCompat, WORKER_CORE } from './compat'
import { OrcaContext } from './orca-context'

const fn = () => undefined
const ALL = ['workspace:read', 'agent:read']

function worker(over: Record<string, unknown> = {}) {
  return {
    api: { major: 1, minor: 10 },
    host: { has: () => true },
    grantedCapabilities: ALL,
    panels: { handle: fn, post: fn },
    settings: { get: fn, set: fn, onDidChange: fn },
    storage: { get: fn, set: fn },
    events: { on: fn },
    log: fn,
    ...over
  }
}

test('compat: today\'s Orca is ok', () => {
  const r = checkCompat(worker())
  assert.equal(r.ok, true)
  assert.equal(r.fatal, false)
  assert.deepEqual(r.host, { major: 1, minor: 10 })
  assert.equal(describeCompat(r), 'compat ok (host API 1.10)')
})

test('compat: a dropped host method degrades its feature, by host.has', () => {
  const r = checkCompat(worker({ host: { has: (m: string) => m !== 'project.list' } }))
  assert.equal(r.ok, false)
  assert.equal(r.fatal, false)
  assert.deepEqual(r.missing.map((m) => m.method), ['project.list'])
  assert.match(describeCompat(r), /degraded.*project\.list not offered/)
})

test('compat: without host.has it falls back to the host API minor', () => {
  const r = checkCompat(worker({ host: {}, api: { major: 1, minor: 5 } }))
  assert.deepEqual(r.missing.map((m) => m.method), ['project.list'])
})

test('compat: a method the person did not consent to is not reported', () => {
  const r = checkCompat(worker({ grantedCapabilities: [], host: { has: () => false } }))
  assert.equal(r.ok, true)
})

test('compat: a missing core API or a new host major is fatal', () => {
  const r = checkCompat(worker({ panels: { post: fn } }))
  assert.equal(r.fatal, true)
  assert.match(r.problems[0], /panels\.handle is missing/)
  const two = checkCompat(worker({ api: { major: 2, minor: 0 } }))
  assert.equal(two.fatal, true)
  assert.match(describeCompat(two), /BROKEN.*host API is 2\.0/)
  assert.equal(WORKER_CORE.length, checkCompat({}).problems.length)
})

test('OrcaContext: a method this Orca lacks turns its feature off without calling it', () => {
  const calls: string[] = []
  const ctx = new OrcaContext({
    granted: ALL,
    has: (m) => m !== 'agents.list' && m !== 'project.list',
    call: async (m) => { calls.push(m); return { workspaces: [], projects: [], agents: [] } },
    on: () => ({ dispose: fn }),
    post: fn,
    log: fn
  })
  ctx.start()
  assert.equal(ctx.canAgents, false)
  assert.equal(ctx.canWorkspace, true)
  assert.deepEqual(calls, ['workspace.readContext'])  // project.list skipped; the focused workspace is read at start
  assert.equal(ctx.view().agentStatus, false)
  ctx.dispose()
})
