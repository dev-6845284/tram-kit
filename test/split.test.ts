// The vault-split warning (src/worker/split.ts): the route rule (W2) for each vault/route pair,
// the live rule (W1) with its grace period and its host-aware wording (tram.graph/1.1), and the worker
// parts that feed it (agent kinds from agents.list, the controller's status). Synthetic ids and hosts only.
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after } from 'node:test'
import { assert, test } from 'orca/testing'
import type { GraphDoc } from '../src/contract'
import type { Status } from '../src/protocol'
import { Controller } from '../src/worker/controller'
import { nextAgent, OrcaContext } from '../src/worker/orca-context'
import {
  HOOKED_AGENTS, hookedKinds, hostLabel, nextSplitCheck, sameHost, SPLIT_GRACE_MS, splitWarning, type SplitAgent, type SplitInput
} from '../src/worker/split'

// The controller tests' `tm`: an empty executable file named tm (their exporter is a stand-in).
const tmDir = mkdtempSync(join(tmpdir(), 'tram-split-tm-'))
const TM = join(tmDir, process.platform === 'win32' ? 'tm.exe' : 'tm')
writeFileSync(TM, '')
chmodSync(TM, 0o755)
after(() => rmSync(tmDir, { recursive: true, force: true }))

const NOW = 1_800_000_000_000
const base: SplitInput = { shown: 'local', routeMode: 'local', workspaceHost: 'local', sessions: [], agents: [], now: NOW }
const agent = (over: Partial<SplitAgent> = {}): SplitAgent =>
  ({ sessionId: 'sid-a', kind: 'claude', state: 'working', since: NOW - SPLIT_GRACE_MS - 1, ...over })

test('split W2: route local, panel shows this computer: no warning', () => {
  assert.equal(splitWarning(base), null)
})

test('split W2: route remote, panel shows this computer: warns without naming the host', () => {
  const split = splitWarning({ ...base, routeMode: 'remote' })
  assert.deepEqual(split, {
    level: 'notice',
    text: "New agents on this computer write to the SSH host's vault (tm-route mode remote); this panel shows this computer's vault"
  })
})

test('split W2: route local, panel shows the SSH host: warns', () => {
  const split = splitWarning({ ...base, shown: 'remote', workspaceHost: null })
  assert.equal(split?.level, 'notice')
  assert.equal(split?.text, "New agents on this computer write to this computer's vault (tm-route mode local); this panel shows the SSH host's vault")
})

test('split W2: route remote, panel shows the SSH host: no warning', () => {
  assert.equal(splitWarning({ ...base, shown: 'remote', routeMode: 'remote' }), null)
})

test('split W2: Follow workspace on a workspace on another machine, route local: no warning', () => {
  // Its agents run on that machine, so this computer's route does not apply to them.
  assert.equal(splitWarning({ ...base, shown: 'remote', workspaceHost: 'remote' }), null)
})

test('split W2: no route mode or no vault shown yet: no warning', () => {
  assert.equal(splitWarning({ ...base, shown: 'remote', routeMode: null }), null)
  assert.equal(splitWarning({ ...base, shown: '', routeMode: 'remote' }), null)
})

test('split W1: an agent without a session in the shown vault warns only after the grace period', () => {
  const young = agent({ since: NOW - SPLIT_GRACE_MS + 5_000 })
  assert.equal(splitWarning({ ...base, agents: [young] }), null)
  assert.equal(nextSplitCheck([young], NOW), 5_000)
  const split = splitWarning({ ...base, agents: [agent()] })
  assert.equal(split?.level, 'warning')
  assert.match(split?.text ?? '', /^1 agent in this workspace has no TaskMem session in this computer's vault/)
  // Its session is in the vault: no warning; an ended node does not count (a resumed session wrote elsewhere).
  assert.equal(splitWarning({ ...base, agents: [agent()], sessions: [{ session_id: 'sid-a' }] }), null)
  assert.ok(splitWarning({ ...base, agents: [agent()], sessions: [{ session_id: 'sid-a', ended: '2026-01-01T00:00:00Z' }] }))
  assert.equal(nextSplitCheck([agent()], NOW), null)
})

test('split W1: hookedKinds adds Codex only when the vault shows a Codex node', () => {
  assert.deepEqual(hookedKinds(null), ['claude', 'antigravity'])
  assert.deepEqual(hookedKinds([{ client: 'claude-code' }, {}]), ['claude', 'antigravity'])
  assert.deepEqual(hookedKinds([{ client: 'codex', ended: '2026-01-01T00:00:00Z' }]), ['claude', 'antigravity', 'codex'])
  const young = agent({ kind: 'codex', since: NOW - SPLIT_GRACE_MS + 5_000 })
  assert.equal(nextSplitCheck([young], NOW), null)
  assert.equal(nextSplitCheck([young], NOW, [{ client: 'codex' }]), 5_000)
})

test('split W1: only TaskMem-hooked agents count, and only active ones', () => {
  assert.deepEqual([...HOOKED_AGENTS], ['claude', 'antigravity', 'codex'])
  // The Gemini CLI and others have no TaskMem hooks: never a session node, so no warning for them.
  for (const kind of ['gemini', 'opencode', null]) assert.equal(splitWarning({ ...base, agents: [agent({ kind })] }), null)
  // Codex hooks are opt-in: a Codex agent counts only once the shown vault has a Codex session node.
  assert.equal(splitWarning({ ...base, agents: [agent({ kind: 'codex' })] }), null)
  assert.equal(splitWarning({ ...base, agents: [agent({ kind: 'codex' })], sessions: [{ session_id: 'x', client: 'claude-code' }] }), null)
  const codexNode = { session_id: 'old-thread', client: 'codex', ended: '2026-01-01T00:00:00Z' }
  assert.ok(splitWarning({ ...base, agents: [agent({ kind: 'codex' })], sessions: [codexNode] }))
  assert.equal(splitWarning({ ...base, agents: [agent({ kind: 'codex' })], sessions: [codexNode, { session_id: 'sid-a', client: 'codex' }] }), null)
  assert.equal(splitWarning({ ...base, agents: [agent({ state: 'done' })] }), null)
  const two = splitWarning({ ...base, agents: [agent({ state: 'waiting' }), agent({ sessionId: 'sid-b', kind: 'antigravity', state: 'blocked' })] })
  assert.match(two?.text ?? '', /^2 agents in this workspace have .*they write to another vault/)
})

test('split W1: agents without a session id are ignored; no snapshot yet: no W1', () => {
  assert.equal(splitWarning({ ...base, agents: [agent({ sessionId: null }), agent({ sessionId: undefined })] }), null)
  assert.equal(splitWarning({ ...base, agents: [agent()], sessions: null }), null)
})

test('split hosts: first DNS label, case-insensitive; unknown names never match', () => {
  assert.equal(hostLabel('Host-A.example.lan'), 'host-a')
  assert.ok(sameHost('host-a', 'HOST-A'))
  assert.ok(sameHost('Host-A.example.lan', 'host-a'))
  assert.ok(sameHost(' host-a.corp ', 'Host-A.home'))
  assert.ok(!sameHost('host-a', 'host-b'))
  assert.ok(!sameHost('host-a', 'host-ab'))
  for (const none of ['', '  ', null, undefined]) {
    assert.ok(!sameHost(none, 'host-a'))
    assert.ok(!sameHost('host-a', none))
  }
  assert.ok(!sameHost('', ''))
})

// tram.graph/1.1: session nodes carry the agent's machine; this computer is host-a.
const HERE = { ...base, thisHost: 'Host-A.example.lan' }
const ses = (session_id: string, host?: string, ended?: string) => ({ session_id, ...(host ? { host } : {}), ...(ended ? { ended } : {}) })

test('split W1 with hosts: live sessions from other machines in the shown vault are normal', () => {
  assert.equal(splitWarning({ ...HERE, sessions: [ses('sid-x', 'host-b'), ses('sid-y', 'host-b')] }), null)
  // The agent's own session is there, whatever machine the node names: matched by session id.
  assert.equal(splitWarning({ ...HERE, agents: [agent()], sessions: [ses('sid-a', 'host-b')] }), null)
  assert.equal(splitWarning({ ...HERE, agents: [agent()], sessions: [ses('sid-a', 'host-a')] }), null)
})

test('split W1 with hosts: says the agents run on this computer and whether the vault has its sessions', () => {
  const some = splitWarning({ ...HERE, agents: [agent()], sessions: [ses('sid-old', 'HOST-A'), ses('sid-x', 'host-b')] })
  assert.deepEqual(some, {
    level: 'warning',
    text: "1 live agent on this computer has no TaskMem session in this computer's vault, which this panel shows: it writes to another vault (tm-route mode or TASKMEM_ROUTE)"
  })
  // Not one live session from this computer (an ended one and other machines' do not count).
  const two = [agent(), agent({ sessionId: 'sid-b', kind: 'antigravity' })]
  const none = splitWarning({ ...HERE, shown: 'remote', routeMode: 'remote', agents: two,
    sessions: [ses('sid-x', 'host-b'), ses('sid-old', 'host-a.example.lan', '2026-01-01T00:00:00Z')] })
  assert.equal(none?.text, "2 live agents on this computer have no TaskMem session in the SSH host's vault, which this panel shows; it has no live session from this computer: they write to another vault (tm-route mode or TASKMEM_ROUTE)")
})

test('split W1 with hosts: a workspace on the SSH host names that machine, never this computer', () => {
  const split = splitWarning({ ...HERE, shown: 'local', workspaceHost: 'remote', agents: [agent()], sessions: [ses('sid-x', 'host-b')] })
  assert.equal(split?.text, "1 live agent on the SSH host has no TaskMem session in this computer's vault, which this panel shows: it writes to another vault (tm-route mode or TASKMEM_ROUTE)")
})

test('split W1 without host data falls back to the tram.graph/1 wording', () => {
  const old = "1 agent in this workspace has no TaskMem session in this computer's vault, which this panel shows: it writes to another vault (tm-route mode or TASKMEM_ROUTE)"
  // No session node carries a host (tram.graph/1 or older hooks), or this computer's name is unknown.
  assert.equal(splitWarning({ ...HERE, agents: [agent()], sessions: [ses('sid-x')] })?.text, old)
  assert.equal(splitWarning({ ...HERE, agents: [agent()], sessions: [] })?.text, old)
  for (const thisHost of [undefined, null, '']) {
    assert.equal(splitWarning({ ...base, thisHost, agents: [agent()], sessions: [ses('sid-x', 'host-a')] })?.text, old)
  }
  // The focused workspace's machine unknown: "in this workspace", as before.
  assert.equal(splitWarning({ ...HERE, workspaceHost: null, agents: [agent()], sessions: [ses('sid-x', 'host-b')] })?.text, old)
  // W2 does not change with hosts.
  assert.deepEqual(splitWarning({ ...HERE, routeMode: 'remote', sessions: [ses('sid-x', 'host-a')] }), splitWarning({ ...base, routeMode: 'remote' }))
})

test('split: both rules at once give one warning naming both', () => {
  const split = splitWarning({ ...base, routeMode: 'remote', agents: [agent()] })
  assert.equal(split?.level, 'warning')
  assert.match(split?.text ?? '', /no TaskMem session.*\. New agents on this computer write to the SSH host's vault/)
})

test('agent record: the kind is remembered, and the active time restarts after done', () => {
  const listed = nextAgent(undefined, 'working', 100, 'claude', 'ws-1', 50)
  assert.deepEqual(listed, { state: 'working', at: 100, kind: 'claude', workspace: 'ws-1', since: 50 })
  const event = nextAgent(listed, 'waiting', 200, null, null)
  assert.deepEqual([event.kind, event.workspace, event.since], ['claude', 'ws-1', 50])
  const done = nextAgent(event, 'done', 300, null, null)
  assert.equal(nextAgent(done, 'working', 400, null, null).since, 400)
})

test('orca context: agent kinds come from agents.list; only the focused workspace counts for the split', async () => {
  const handlers: Record<string, (p: never) => void> = {}
  const ctx = new OrcaContext({
    granted: ['workspace:read', 'agent:read'],
    call: async (method) => {
      if (method === 'workspace.list') return { workspaces: [{ id: 'ws-1', name: 'w', branch: 'main', hostId: 'local' }] }
      if (method === 'project.list') return { projects: [] }
      return { agents: [{ state: 'working', sessionId: 'sid-c', agent: 'claude', stateStartedAt: Date.now() - 5_000 }, { state: 'working', agent: 'codex' }] }
    },
    on: (event, handler) => { handlers[event] = handler; return { dispose() {} } },
    post: () => {},
    log: () => {}
  })
  ctx.start()
  await ctx.focus({ workspaceId: 'ws-1', branch: 'main', displayName: 'w' })
  await new Promise((r) => setTimeout(r, 20))
  handlers['agent.status.changed']!({ sessionId: 'sid-c', state: 'waiting', receivedAt: Date.now(), workspaceListId: 'ws-1' } as never)
  handlers['agent.status.changed']!({ sessionId: 'sid-far', state: 'working', receivedAt: Date.now(), workspaceListId: 'ws-2' } as never)
  const agents = ctx.splitAgents()
  assert.deepEqual(agents.map((a) => [a.sessionId, a.kind, a.state]), [['sid-c', 'claude', 'waiting']])
  assert.ok(Date.now() - agents[0]!.since >= 5_000)
  ctx.dispose()
})

function sessionDoc(ids: string[], host?: string): GraphDoc {
  const nodes = ids.map((id, i) => ({
    key: `ses-x-${i}`, kind: 'session', state: 'live', realm: 'alpha', title: id, path: `TaskMem/s/${i}.md`, created: null, updated: null,
    archived: false, tree_parent: null, depth: 0, order: 0, session_id: id, ...(host ? { host } : {})
  }))
  return {
    contract: host ? 'tram.graph/1.1' : 'tram.graph/1', generated: '2026-12-12T10:00:00Z', scope: { realms: null, archived: true }, realms: ['alpha'],
    nodes, edges: [], stats: { nodes: nodes.length, edges: 0, unresolved: 0, ms: 1 }, warnings: []
  }
}

test('controller: the status carries the split and posts again when an agent passes the grace period', async () => {
  const vault = mkdtempSync(join(tmpdir(), 'tram-split-'))
  mkdirSync(join(vault, 'TaskMem'))
  const posts: Status[] = []
  const ctl = new Controller({
    settings: { get: async () => ({ source: 'local', tmPath: TM, vault }) },
    post: (_event, status) => posts.push(status),
    log: () => {},
    readRoute: () => ({ mode: 'remote', local: {}, remote: {} })
  }, async () => sessionDoc(['sid-known']))
  try {
    const status = await ctl.refresh()
    assert.equal(status.phase, 'ready', status.message)
    assert.equal(status.split?.level, 'notice')
    assert.match(status.split?.text ?? '', /tm-route mode remote/)
    const now = Date.now()
    ctl.setAgents([
      { sessionId: 'sid-known', kind: 'claude', state: 'working', since: now - 2 * SPLIT_GRACE_MS },
      { sessionId: 'sid-new', kind: 'claude', state: 'working', since: now - SPLIT_GRACE_MS + 300 }
    ])
    assert.equal(ctl.status.split?.level, 'notice')  // sid-new is still in its grace period
    await new Promise((r) => setTimeout(r, 600))
    const last = posts[posts.length - 1]!
    assert.equal(last.split?.level, 'warning')
    assert.match(last.split?.text ?? '', /^1 agent in this workspace has no TaskMem session/)
    ctl.setAgents([])
    assert.equal(posts[posts.length - 1]!.split?.level, 'notice')
  } finally {
    ctl.dispose()
    rmSync(vault, { recursive: true, force: true })
  }
})

test('controller: the split compares session hosts with this computer (thisHost, else os.hostname())', async () => {
  const vault = mkdtempSync(join(tmpdir(), 'tram-split-'))
  mkdirSync(join(vault, 'TaskMem'))
  const make = (thisHost: string) => new Controller({
    settings: { get: async () => ({ source: 'local', tmPath: TM, vault }) },
    post: () => {},
    log: () => {},
    readRoute: () => ({ mode: 'local', local: {}, remote: {} }),
    thisHost
  }, async () => sessionDoc(['sid-other'], 'host-b'))
  const elsewhere = make('host-a')
  const same = make('HOST-B.example.lan')
  try {
    for (const ctl of [elsewhere, same]) {
      assert.equal((await ctl.refresh()).phase, 'ready')
      ctl.setWorkspaceHost('local')
      ctl.setAgents([{ sessionId: 'sid-new', kind: 'claude', state: 'working', since: Date.now() - 2 * SPLIT_GRACE_MS }])
    }
    assert.match(elsewhere.status.split?.text ?? '', /^1 live agent on this computer has .*; it has no live session from this computer:/)
    assert.match(same.status.split?.text ?? '', /^1 live agent on this computer has no TaskMem session in this computer's vault, which this panel shows: it writes/)
  } finally {
    elsewhere.dispose()
    same.dispose()
    rmSync(vault, { recursive: true, force: true })
  }
})

test('panel footer: the vault buttons carry the split reason; the status line is unchanged', async () => {
  // @ts-expect-error plain JS module without type declarations
  const { splitOf, statusLine, vaultOptions } = await import('../panel/tram/footer.js')
  const ready = { phase: 'ready', message: '', source: 'local', sshHost: '', mode: 'auto', generated: null, stats: { nodes: 2 } }
  const split = { level: 'notice', text: 'New agents on this computer write to the SSH host\'s vault (tm-route mode remote); this panel shows this computer\'s vault' }
  const labels = vaultOptions({ ...ready, split }).map((o: { label: string }) => o.label)
  assert.equal(labels.length, 3)
  for (const label of labels) assert.match(label, /Reading: this computer\. Warning: New agents on this computer .*vault\.$/)
  assert.ok(vaultOptions(ready).every((o: { label: string }) => !o.label.includes('Warning')))
  assert.equal(splitOf(ready), null)
  assert.equal(splitOf({ ...ready, split: { level: 'notice', text: '' } }), null)
  const info = { status: ready, loadError: null, firstLoad: false, shown: 1, total: 2, arranging: false, notice: '', compat: '' }
  assert.equal(statusLine(info), '1 of 2 notes in the graph · read ')
  assert.equal(statusLine({ ...info, firstLoad: true }), 'Reading the vault…')
  assert.equal(statusLine({ ...info, loadError: 'boom' }), 'Could not load the graph: boom')
})

test('the status line shows the source change note', async () => {
  const { statusLine } = await import('../panel/tram/footer.js')
  const status = { phase: 'ready', stats: { nodes: 2 }, generated: null, sshHost: '', sourceChange: 'SSH host changed at 09:05 (see the plugin log)' }
  assert.equal(statusLine({ status, shown: 1, total: 2 }), '1 of 2 notes in the graph · read  · SSH host changed at 09:05 (see the plugin log)')
  assert.equal(statusLine({ status: { phase: 'error', message: 'x', sourceChange: 'n' } }), 'x · n')
})
