// W1 (src/worker/split.ts) with the payloads Orca really sends (host API 1.10, see the typings in
// .orca/types/orca-host): `agents.list` rows { terminalId, title, agent, state, stateStartedAt,
// sessionId?: string | null, task } and `agent.status.changed` { workspaceId (raw worktree id),
// workspaceListId (the id workspace.list and workspace.readContext give), paneKey, terminalId?,
// title?, state, receivedAt, mainAgent?, sessionId? } - no agent kind in events. `sessionId` is the
// client's own session id (Claude Code's hook `session_id`), the one TaskMem's session node records.
// Synthetic ids and hosts only.
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after } from 'node:test'
import { assert, test } from 'orca/testing'
import type { GraphDoc } from '../src/contract'
import type { Status } from '../src/protocol'
import { Controller, W1_LOG_GAP_MS } from '../src/worker/controller'
import { anonymousKeys, OrcaContext } from '../src/worker/orca-context'
import { SPLIT_GRACE_MS, splitWarning, w1Count, w1Line, type SplitAgent, type SplitInput } from '../src/worker/split'

// A folder workspace without an Orca identity: list id, context id and event workspaceListId are all the raw worktree id.
const WS = 'repo-0001::C:\\work\\folder'
const NOW = 1_800_000_000_000
const base: SplitInput = { shown: 'local', routeMode: 'local', workspaceHost: 'local', sessions: [], agents: [], now: NOW, thisHost: 'host-a' }
const agent = (over: Partial<SplitAgent> = {}): SplitAgent => ({ sessionId: 'sid-a', kind: 'claude', state: 'working', since: NOW - SPLIT_GRACE_MS - 1, ...over })

// The controller tests' `tm`: an empty executable file named tm (their exporter is a stand-in).
const tmDir = mkdtempSync(join(tmpdir(), 'tram-w1-tm-'))
const TM = join(tmDir, process.platform === 'win32' ? 'tm.exe' : 'tm')
writeFileSync(TM, '')
chmodSync(TM, 0o755)
after(() => rmSync(tmDir, { recursive: true, force: true }))

type Handlers = Record<string, (p: never) => void>

function fakeContext(rows: () => unknown[], focus = { workspaceId: WS, branch: '', displayName: '~', terminals: [] }) {
  const handlers: Handlers = {}
  const posts: number[] = []
  const ctx = new OrcaContext({
    granted: ['workspace:read', 'agent:read'],
    call: async (method) => {
      if (method === 'workspace.list') return { workspaces: [{ id: focus.workspaceId, name: '~', branch: null, hostId: 'local' }] }
      if (method === 'project.list') return { projects: [] }
      if (method === 'workspace.readContext') return focus
      return { agents: rows() }
    },
    on: (event, handler) => { handlers[event] = handler; return { dispose() {} } },
    post: () => posts.push(Date.now()),
    log: () => {}
  })
  return { ctx, handlers, posts }
}

const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms))
/** Lets the next relist run now instead of after AGENT_RELIST_MS. */
const unthrottle = (ctx: OrcaContext) => { (ctx as unknown as { lastList: number }).lastList = 0 }

function event(over: Record<string, unknown>) {
  return { workspaceId: WS, workspaceListId: WS, paneKey: 'tab-2:leaf-1', terminalId: 'term-2', state: 'working', receivedAt: Date.now(), ...over } as never
}

function localDoc(ids: string[], host = 'host-a'): GraphDoc {
  const nodes = ids.map((id, i) => ({
    key: `ses-x-${i}`, kind: 'session', state: 'live', realm: 'alpha', title: id, path: `TaskMem/s/${i}.md`, created: null, updated: null,
    archived: false, tree_parent: null, depth: 0, order: 0, session_id: id, host
  }))
  return {
    contract: 'tram.graph/1.1', generated: '2026-12-12T10:00:00Z', scope: { realms: null, archived: true }, realms: ['alpha'],
    nodes, edges: [], stats: { nodes: nodes.length, edges: 0, unresolved: 0, ms: 1 }, warnings: []
  }
}

test('anonymous keys: a terminal first, else the pane; nothing without either', () => {
  assert.deepEqual(anonymousKeys({ terminal: 't1', pane: 'p1' }), ['t:t1', 'p:p1'])
  assert.deepEqual(anonymousKeys({ pane: 'p1' }), ['p:p1'])
  assert.deepEqual(anonymousKeys({ sessionId: 's' }), [])
})

test('orca context: an agent without a session id is kept by terminal, gets its kind from agents.list, and moves to its session id', async () => {
  let rows: unknown[] = []
  const { ctx, handlers } = fakeContext(() => rows)
  ctx.start()
  await tick()
  rows = [{ terminalId: 'term-2', title: 'claude', agent: 'claude', state: 'working', stateStartedAt: Date.now() - 2_000, sessionId: null, task: null }]
  unthrottle(ctx)
  handlers['agent.status.changed']!(event({ receivedAt: Date.now() - 5_000 }))  // before Orca has the session id
  await tick()
  let agents = ctx.splitAgents()
  assert.deepEqual(agents.map((a) => [a.sessionId, a.kind, a.state]), [[null, 'claude', 'working']])
  const since = agents[0]!.since
  handlers['agent.status.changed']!(event({ state: 'waiting', sessionId: 'sid-new', mainAgent: { state: 'waiting', stateStartedAt: Date.now() } }))
  agents = ctx.splitAgents()
  assert.deepEqual(agents.map((a) => [a.sessionId, a.kind, a.state]), [['sid-new', 'claude', 'waiting']])
  assert.equal(agents[0]!.since, since, 'still active: the active time carries over')
  assert.equal(ctx.anonymous.size, 0)
  assert.deepEqual(Object.keys(ctx.view().agents), ['sid-new'], 'the panel only ever gets session ids')
  assert.deepEqual(ctx.splitCounts(), { agents: 1, withSession: 1, hooked: 1, focused: 1 })
  ctx.dispose()
})

test('orca context: an event naming neither session, terminal nor pane is ignored', async () => {
  const { ctx, handlers } = fakeContext(() => [])
  ctx.start()
  await tick()
  handlers['agent.status.changed']!(event({ terminalId: undefined, paneKey: undefined }))
  assert.equal(ctx.splitAgents().length, 0)
  ctx.dispose()
})

test('orca context: an identity workspace matches by workspaceListId, not the raw workspaceId', async () => {
  const focus = { workspaceId: 'identity:wt2:local:inst-1', branch: 'main', displayName: 'w', terminals: [] }
  const { ctx, handlers } = fakeContext(() => [], focus)
  ctx.start()
  await tick()
  handlers['agent.status.changed']!(event({ workspaceId: 'repo-0002::/src/w', workspaceListId: focus.workspaceId, sessionId: 'sid-i' }))
  handlers['agent.status.changed']!(event({ workspaceId: 'repo-0003::/src/v', workspaceListId: 'identity:wt2:local:inst-2', sessionId: 'sid-o', terminalId: 'term-9' }))
  assert.deepEqual(ctx.splitAgents().map((a) => a.sessionId), ['sid-i'])
  ctx.dispose()
})

test('orca context: the kind is asked again while an active agent in the focused workspace has none', async () => {
  let calls = 0
  const { ctx, handlers } = fakeContext(() => { calls++; return [] })
  ctx.start()
  await tick()
  const before = calls
  unthrottle(ctx)
  handlers['agent.status.changed']!(event({ sessionId: 'sid-late' }))
  await tick()
  assert.equal(calls, before + 1, 'one relist at once')
  assert.ok((ctx as unknown as { relistTimer: unknown }).relistTimer, 'and another one queued, since agents.list did not name it yet')
  ctx.dispose()
})

test('split W1: an agent without a session id counts only against the live sessions from this computer', () => {
  const anon = agent({ sessionId: null })
  const here = (n: number) => Array.from({ length: n }, (_, i) => ({ session_id: `sid-h${i}`, host: 'host-a' }))
  // No live session from this computer in the shown vault: it writes elsewhere.
  assert.equal(w1Count({ ...base, sessions: [{ session_id: 'sid-x', host: 'host-b' }], agents: [anon] }).missing, 1)
  assert.match(splitWarning({ ...base, sessions: [{ session_id: 'sid-x', host: 'host-b' }], agents: [anon] })?.text ?? '', /^1 live agent on this computer has/)
  // One live session from this computer that no matched agent holds: it may be this agent's.
  assert.equal(splitWarning({ ...base, sessions: here(1), agents: [anon] }), null)
  // That session belongs to a matched agent: the other one is missing.
  assert.equal(w1Count({ ...base, sessions: here(1), agents: [agent({ sessionId: 'sid-h0' }), anon] }).missing, 1)
  // No host data, a workspace on another machine, or still in its grace period: no warning.
  assert.equal(splitWarning({ ...base, sessions: [{ session_id: 'sid-x' }], agents: [anon] }), null)
  assert.equal(splitWarning({ ...base, workspaceHost: 'remote', sessions: [{ session_id: 'sid-x', host: 'host-b' }], agents: [anon] }), null)
  assert.equal(splitWarning({ ...base, sessions: [], agents: [agent({ sessionId: null, since: NOW - 1_000 })] }), null)
})

test('split W1: the debug line has counts and booleans only', () => {
  const input = { ...base, sessions: [{ session_id: 'sid-a', host: 'host-a' }], agents: [agent(), agent({ sessionId: 'sid-b', since: NOW - 90_000 })] }
  const { line, key } = w1Line(input, { agents: 4, withSession: 3, hooked: 2, focused: 2 })
  assert.equal(line, 'split W1: agents 4 (with session id 3, hooked 2, in focused workspace 2), candidates 2, oldest age 90s, matched 1 -> warn yes')
  assert.ok(!line.includes('sid-'), 'never an id')
  assert.equal(w1Line({ ...input, now: NOW + 1_000 }, { agents: 4, withSession: 3, hooked: 2, focused: 2 }).key, key, 'the age alone is no change')
  assert.equal(w1Line({ ...base, sessions: null }, { agents: 0, withSession: 0, hooked: 0, focused: 0 }).line,
    'split W1: agents 0 (with session id 0, hooked 0, in focused workspace 0), candidates 0, oldest age none, matched 0 -> warn no')
})

test('W1, the reported case: a terminal claude with TASKMEM_ROUTE=remote waits 70 s in the focused workspace; its session is only in the other vault', async () => {
  const vault = mkdtempSync(join(tmpdir(), 'tram-w1-'))
  mkdirSync(join(vault, 'TaskMem'))
  const logs: string[] = []
  const posts: Status[] = []
  const ctl = new Controller({
    settings: { get: async () => ({ source: 'auto', tmPath: TM, vault }) },
    post: (_e, status) => posts.push(status),
    log: (m) => logs.push(m),
    readRoute: () => ({ mode: 'local', local: {}, remote: {} }),
    thisHost: 'host-a'
  }, async () => localDoc(['sid-parent']))
  const t0 = Date.now()
  let rows: unknown[] = [{ terminalId: 'term-1', title: 'parent', agent: 'claude', state: 'working', stateStartedAt: t0 - 3_600_000, sessionId: 'sid-parent', task: null }]
  const { ctx, handlers } = fakeContext(() => rows)
  const sync = () => ctl.setAgents(ctx.splitAgents(), ctx.splitCounts())
  try {
    ctx.start()
    await tick()
    ctl.setWorkspaceHost('local')
    assert.equal((await ctl.refresh()).source, 'local')
    sync()
    assert.equal(ctl.status.split, undefined, 'the parent agent has its session in the shown vault')
    // A new Orca terminal runs claude: SessionStart (done), then a prompt (working) 70 s ago, then AskUserQuestion (waiting).
    rows = [...rows, { terminalId: 'term-2', title: 'claude', agent: 'claude', state: 'waiting', stateStartedAt: t0 - 60_000, sessionId: 'sid-remote', task: null }]
    unthrottle(ctx)
    handlers['agent.status.changed']!(event({ state: 'done', receivedAt: t0 - 75_000, sessionId: 'sid-remote' }))
    handlers['agent.status.changed']!(event({ state: 'working', receivedAt: t0 - 70_000, sessionId: 'sid-remote' }))
    handlers['agent.status.changed']!(event({ state: 'waiting', receivedAt: t0 - 60_000, sessionId: 'sid-remote' }))
    await tick()
    sync()
    assert.equal(ctl.status.split?.level, 'warning')
    assert.match(ctl.status.split?.text ?? '', /^1 live agent on this computer has no TaskMem session in this computer's vault, which this panel shows: it writes to another vault/)
    assert.equal(posts[posts.length - 1]!.split?.level, 'warning', 'the panel is told')
    await new Promise((r) => setTimeout(r, W1_LOG_GAP_MS + 100))  // the line before came less than a gap ago
    assert.match(logs.filter((l) => l.startsWith('split W1:')).pop() ?? '', /hooked 2, in focused workspace 2\), candidates 2, oldest age \d+s, matched 1 -> warn yes$/)
  } finally {
    ctx.dispose()
    ctl.dispose()
    rmSync(vault, { recursive: true, force: true })
  }
})

test('controller: the W1 line is logged when what W1 sees changes, at most once per gap', async () => {
  const vault = mkdtempSync(join(tmpdir(), 'tram-w1-'))
  mkdirSync(join(vault, 'TaskMem'))
  const logs: string[] = []
  const ctl = new Controller({
    settings: { get: async () => ({ source: 'local', tmPath: TM, vault }) },
    post: () => {},
    log: (m) => logs.push(m),
    readRoute: () => ({ mode: 'local', local: {}, remote: {} })
  }, async () => localDoc([]))
  try {
    await ctl.refresh()
    const w1 = () => logs.filter((l) => l.startsWith('split W1:'))
    assert.equal(w1().length, 0, 'nothing before Orca names an agent')
    ctl.setAgents([agent({ since: Date.now() - 2 * SPLIT_GRACE_MS })])
    ctl.setAgents([agent({ since: Date.now() - 2 * SPLIT_GRACE_MS })])
    assert.equal(w1().length, 1, 'the same picture is logged once')
    assert.match(w1()[0]!, /warn yes$/)
    ctl.setAgents([])
    assert.equal(w1().length, 1, 'a change within the gap waits')
    await new Promise((r) => setTimeout(r, W1_LOG_GAP_MS + 100))
    assert.equal(w1().length, 2)
    assert.match(w1()[1]!, /candidates 0, oldest age none, matched 0 -> warn no$/)
  } finally {
    ctl.dispose()
    rmSync(vault, { recursive: true, force: true })
  }
})
