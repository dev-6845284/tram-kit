// Workspace names for tasks and agents (orca-links.ts): the session -> workspace name mapping and
// the start scan, against plain stand-in hosts. Nothing here opens anything in Orca.
import { assert, test } from 'orca/testing'
import type { OrcaContextView } from '../protocol'
import { OrcaContext } from './orca-context'
import { scanAgents, workspaceNames, type SessionPlace } from './orca-links'

const DAY = 24 * 60 * 60 * 1000

test('orca links: names only fresh, placed sessions whose workspace has a name', () => {
  const now = 10 * DAY
  const places = new Map<string, SessionPlace>([
    ['old', { workspace: 'w-a', at: now - 2 * DAY }],
    ['a', { workspace: 'w-a', at: now - 1000 }],
    ['unnamed', { workspace: 'w-x', at: now }],
    ['nowhere', { workspace: null, at: now }]
  ])
  assert.deepEqual(workspaceNames(places, new Map([['w-a', 'repo'], ['w-x', '']]), DAY, now), { a: 'repo' })
})

function scanHost(minor: number) {
  const calls: [string, unknown][] = []
  const host = {
    granted: ['workspace:read', 'agent:read'], minor,
    call: async (method: string, params?: unknown) => {
      calls.push([method, params])
      if (method === 'workspace.list') {
        return { workspaces: [
          { id: 'w1', name: 'one', status: { terminalCount: 2 } }, { id: 'w2', name: 'two', status: { terminalCount: 0 } },
          { id: 'w3', name: 'three', status: { terminalCount: 1 } }
        ] }
      }
      if ((params as { workspaceId: string }).workspaceId === 'w3') throw new Error('gone')
      return { agents: [{ sessionId: 's1', state: 'working' }, { sessionId: null, state: 'done' }] }
    }
  }
  return { host, calls }
}

test('orca links: the start scan lists agents of busy workspaces only, on host API 1.10', async () => {
  const old = scanHost(9)
  assert.equal(await scanAgents(old.host, new Map(), () => {}), 0)
  assert.deepEqual(old.calls, [])
  const { host, calls } = scanHost(10)
  const names = new Map<string, string>()
  const seen: string[] = []
  assert.equal(await scanAgents(host, names, (w, a) => seen.push(`${w}:${a.sessionId}`)), 2)
  assert.deepEqual(calls.map(([m, p]) => `${m} ${JSON.stringify(p)}`),
    ['workspace.list {"includeStatus":true}', 'agents.list {"workspaceId":"w1"}', 'agents.list {"workspaceId":"w3"}'])
  assert.deepEqual(seen, ['w1:s1', 'w1:null'])
  assert.equal(names.get('w2'), 'two')
})

function contextFor(granted: string[]) {
  const handlers: Record<string, (p: never) => void> = {}
  const calls: [string, unknown][] = []
  const posts: OrcaContextView[] = []
  const ctx = new OrcaContext({
    granted, minor: 9,
    call: async (method, params) => {
      calls.push([method, params])
      if (method === 'workspace.list') return { workspaces: [{ id: 'uuid::/home/someone/tram', name: 'tram-kit', branch: 'main' }] }
      if (method === 'project.list') return { projects: [] }
      if (method === 'agents.list') return { agents: [] }
      return {}
    },
    on: (event, handler) => {
      handlers[event] = handler
      return { dispose() {} }
    },
    post: (view) => posts.push(view),
    log: () => {}
  })
  return { ctx, handlers, calls, posts }
}

test('orca context: an agent event places its session; the view names the workspace, never its id or path', async () => {
  const { ctx, handlers, calls } = contextFor(['workspace:read', 'agent:read'])
  ctx.start()
  handlers['workspace.changed']!({ context: { workspaceId: 'uuid::/home/someone/tram', branch: 'main', displayName: 'tram-kit' } } as never)
  handlers['agent.status.changed']!({ sessionId: 's9', state: 'working', receivedAt: Date.now(), workspaceListId: 'uuid::/home/someone/tram' } as never)
  await new Promise((r) => setTimeout(r, 50))
  const view = ctx.view()
  assert.deepEqual(view.workspaces, { s9: 'tram-kit' })
  assert.ok(!JSON.stringify(view).includes('/home/someone'), 'no workspace id or path reaches the panel')
  assert.ok(!('links' in view), 'no link-out state: TRAM Kit opens nothing in Orca')
  assert.ok(!calls.some(([m]) => m === 'workspace.open' || m === 'commands.run'), 'no workspace:write calls')
  ctx.dispose()
})

test('orca context: without workspace:read no workspace is named', async () => {
  const { ctx, handlers } = contextFor(['agent:read'])
  ctx.start()
  handlers['agent.status.changed']!({ sessionId: 's9', state: 'working', receivedAt: Date.now(), workspaceListId: 'w' } as never)
  assert.deepEqual(ctx.view().workspaces, {})
  ctx.dispose()
})
