// Pure helpers of the worker: paging, frontmatter, vault containment, watch filter, debounce.
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { findTm } from './config'
import { hostLabel, matchWorkspace, OrcaContext } from './orca-context'
import type { OrcaContextView } from '../protocol'
import { assert, test } from 'orca/testing'
import { explainFailure, exportArgs, paginate } from './exporter'
import { insideVault, splitFrontmatter } from './notes'
import { debounce, relevant } from './watch'

test('paginate keeps every item and respects the budget', () => {
  const nodes = Array.from({ length: 50 }, (_, i) => ({ key: `n${i}`, pad: 'x'.repeat(90) }))
  const edges = Array.from({ length: 30 }, (_, i) => ({ source: `n${i}`, target: `n${i + 1}` }))
  const pages = paginate({ nodes, edges } as never, 1_000)
  assert.ok(pages.length > 5)
  assert.equal(pages.flatMap((p) => p.nodes).length, 50)
  assert.equal(pages.flatMap((p) => p.edges).length, 30)
  for (const page of pages) assert.ok(JSON.stringify(page).length < 1_200)
})

test('export arguments', () => {
  assert.deepEqual(exportArgs([], false), ['export', 'graph'])
  assert.deepEqual(exportArgs(['a'], true), ['export', 'graph', '--realm', 'a', '--archived'])
})

test('explains an old TaskMem without the export verb', () => {
  assert.match(explainFailure("tm: error: invalid choice: 'export'", 'x'), /no `tm export graph`/)
  assert.equal(explainFailure('', 'fallback'), 'fallback')
})

test('splits frontmatter from the body', () => {
  assert.deepEqual(splitFrontmatter('---\na: 1\n---\nbody\n'), { front: 'a: 1', body: 'body\n' })
  assert.deepEqual(splitFrontmatter('no front'), { front: '', body: 'no front' })
  assert.deepEqual(splitFrontmatter('---\nopen'), { front: '', body: '---\nopen' })
})

test('note paths stay inside the vault', () => {
  assert.equal(insideVault('/v', 'TaskMem/a.md'), resolve('/v', 'TaskMem', 'a.md')) // C:\v\TaskMem\a.md on Windows
  assert.equal(insideVault('/v', '../etc/passwd'), null)
  assert.equal(insideVault('/v', '/etc/passwd'), null)
})

test('a tm setting counts only when the worker can start it: on Windows an .exe or .com', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tram-tm-'))
  try {
    for (const name of ['tm.exe', 'tm.COM', 'tm.cmd', 'tm.bat', 'tm.mjs', 'tm']) {
      writeFileSync(join(dir, name), '')
      chmodSync(join(dir, name), 0o755)
    }
    assert.equal(findTm(join(dir, 'tm.exe'), '', 'win32'), join(dir, 'tm.exe'))
    assert.equal(findTm(join(dir, 'tm.COM'), '', 'win32'), join(dir, 'tm.COM'))
    for (const name of ['tm.cmd', 'tm.bat', 'tm.mjs', 'tm']) assert.equal(findTm(join(dir, name), '', 'win32'), '', name)
    if (process.platform !== 'win32') {
      assert.equal(findTm(join(dir, 'tm'), '', 'linux'), join(dir, 'tm'))
      assert.equal(findTm(join(dir, 'tm.mjs'), '', 'linux'), '')  // named neither tm nor taskmem (guard.ts)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('watch filter ignores state, temp and conflict files', () => {
  assert.ok(relevant('global/Memory/fact-a.md'))
  assert.ok(!relevant('.tm/changes.jsonl'))
  assert.ok(!relevant('.tm/x.md'))
  assert.ok(!relevant('a/b.md.tmp'))
  assert.ok(!relevant('a/fact.sync-conflict-20261211-101010-ABCDEFG.md'))
  assert.ok(relevant(null))
})

test('debounce fires once after a burst', async () => {
  let calls = 0
  const d = debounce(() => calls++, 20, 1_000)
  d.trigger()
  d.trigger()
  d.trigger()
  await new Promise((r) => setTimeout(r, 60))
  assert.equal(calls, 1)
  d.dispose()
})

test('orca context: focused workspace gives its project, agent events give status', async () => {
  const handlers: Record<string, (p: never) => void> = {}
  const posts: OrcaContextView[] = []
  const ctx = new OrcaContext({
    granted: ['workspace:read', 'agent:read'],
    call: async (method) => {
      if (method === 'workspace.list') {
        return { workspaces: [{ id: 'w1', name: 'tram-kit', projectId: 'p1', project: 'TRAM Kit', branch: 'main' }] }
      }
      if (method === 'project.list') return { projects: [{ id: 'p1', name: 'TRAM Kit' }, { id: 'p2', name: 'Old', hidden: true }] }
      return { agents: [{ state: 'working', sessionId: 's1' }] }
    },
    on: (event, handler) => {
      handlers[event] = handler
      return { dispose() {} }
    },
    post: (view) => posts.push(view),
    log: () => {}
  })
  ctx.start()
  handlers['workspace.changed']!({ context: { workspaceId: 'w1', branch: 'main', displayName: 'tram-kit' } } as never)
  handlers['agent.status.changed']!({ sessionId: 's2', state: 'waiting', receivedAt: Date.now() } as never)
  await new Promise((r) => setTimeout(r, 500))
  const view = ctx.view()
  assert.deepEqual(view.project, { id: 'p1', name: 'TRAM Kit' })
  assert.deepEqual(view.projects, [{ id: 'p1', name: 'TRAM Kit' }])
  assert.deepEqual(view.agents, { s1: 'working', s2: 'waiting' })
  assert.ok(posts.length >= 1)
  ctx.dispose()
})

// workspace.list rows exactly as Orca 1.4.308 builds them (main-lazy-plugins zd): a worktree names its repo
// as `projectId` (a UUID) and `project`; a folder workspace has null for both; the id is `<uuid>::<path>`.
const REAL_ROWS = [
  { id: '0b9c2a4e-1111-4000-8000-000000000001::/home/someone', kind: 'worktree', name: '~', project: '~', projectId: 'e3113364-0000-4000-8000-00000000a001', path: '/home/someone', branch: null, hostId: 'local' },
  { id: '0b9c2a4e-1111-4000-8000-000000000002::/home/someone/tram', kind: 'worktree', name: 'tram-kit', project: null, projectId: 'e3113364-0000-4000-8000-00000000a002', path: '/home/someone/tram', branch: 'main', hostId: 'local' },
  { id: 'folder:7d1e', kind: 'folder', name: 'notes', project: null, projectId: null, path: '/home/someone/notes', branch: null, hostId: null }
]

test('orca context: real workspace.list rows give the focused project (SET LINK regression)', async () => {
  const posts: OrcaContextView[] = []
  const ctx = new OrcaContext({
    granted: ['workspace:read'],
    call: async (method) => (method === 'workspace.list' ? { workspaces: REAL_ROWS, truncated: false } : { projects: [] }),
    on: () => ({ dispose() {} }),
    post: (view) => posts.push(view),
    log: () => {}
  })
  await ctx.focus({ workspaceId: REAL_ROWS[0]!.id, branch: '', displayName: '~' })
  assert.deepEqual(ctx.view().project, { id: 'e3113364-0000-4000-8000-00000000a001', name: '~' })
  assert.equal(ctx.view().workspace, true)
  await new Promise((r) => setTimeout(r, 20))
  assert.deepEqual(posts.at(-1)?.project, { id: 'e3113364-0000-4000-8000-00000000a001', name: '~' })  // what the panel gets
  await ctx.focus({ workspaceId: REAL_ROWS[1]!.id, branch: 'main', displayName: 'tram-kit' })
  assert.deepEqual(ctx.view().project, { id: 'e3113364-0000-4000-8000-00000000a002', name: 'tram-kit' })  // no project name: the row's
  await ctx.focus({ workspaceId: 'folder:7d1e', branch: '', displayName: 'notes' })
  assert.equal(ctx.view().project, null)  // a folder workspace belongs to no project
  ctx.dispose()
})

test('orca context: a context with an id matches by id only', () => {
  const rows = [{ id: 'a', name: 'x', branch: 'dev', hostId: 'local' }, { id: 'b', name: '~', branch: '', projectId: 'p', hostId: 'local' }]
  const same = matchWorkspace({ workspaceId: 'b', displayName: '~', branch: '' }, rows)
  assert.deepEqual([same.row?.id, same.host, same.found], ['b', 'local', true])
  // Same name and branch as a local row, but another id: a workspace on a host the list leaves out.
  const far = matchWorkspace({ workspaceId: 'uuid-1::/home/someone', displayName: '~', branch: '' }, rows)
  assert.deepEqual([far.row, far.host, far.found], [null, 'remote', false])
  const cut = matchWorkspace({ workspaceId: 'uuid-1::/home/someone', displayName: '~', branch: '' }, rows, true)
  assert.deepEqual([cut.row, cut.host], [null, null])
  assert.equal(matchWorkspace({ workspaceId: 'r', displayName: 'y', branch: 'main' }, [{ id: 'r', name: 'y', branch: 'main', hostId: 'runtime:1' }]).host, 'remote')
  assert.deepEqual(matchWorkspace(null, rows), { row: null, host: null, found: false })
})

test('orca context: name and branch match only a context without an id', () => {
  const rows = [{ id: 'a', name: 'x', branch: 'dev' }, { id: 'b', name: 'y', branch: 'main', projectId: 'p', hostId: 'ssh:devbox' }]
  const byName = matchWorkspace({ displayName: 'y', branch: 'main' }, rows)
  assert.deepEqual([byName.row?.id, byName.host, byName.found], ['b', 'remote', false])
  assert.equal(matchWorkspace({ displayName: 'x', branch: 'dev' }, rows).host, 'local')  // no host recorded: this computer
  assert.equal(matchWorkspace({ displayName: 'z', branch: 'main' }, rows).host, null)
  assert.equal(matchWorkspace({ workspaceId: 'zz', displayName: 'y', branch: 'main' }, rows).row, null)
})

function contextHost(calls: string[], context: unknown, offered = true) {
  const logs: string[] = []
  const host = {
    granted: ['workspace:read'],
    has: (method: string) => offered || method !== 'workspace.readContext',
    call: async (method: string) => {
      calls.push(method)
      if (method === 'workspace.readContext') return context
      if (method === 'workspace.list') return { workspaces: [{ id: 'here', kind: 'folder', name: '~', project: null, projectId: null, path: '/home/someone', branch: null, hostId: 'local' }], truncated: false }
      return { projects: [] }
    },
    on: () => ({ dispose() {} }),
    post: () => {},
    log: (m: string) => logs.push(m)
  }
  return { host, logs }
}

test('orca context: start reads the focused workspace and settles the first focus', async () => {
  const calls: string[] = []
  const { host, logs } = contextHost(calls, { workspaceId: 'uuid-2::/home/someone', branch: '', displayName: '~', terminals: [] })
  const ctx = new OrcaContext(host)
  ctx.start()
  assert.equal(await ctx.firstFocus, 'remote')
  assert.ok(calls.includes('workspace.readContext'))
  assert.equal(ctx.view().host, 'remote')
  assert.deepEqual(logs, ['workspace host: none, id not listed, truncated false -> remote'])
  await ctx.focus({ workspaceId: 'uuid-2::/home/someone', branch: '', displayName: '~' })
  assert.equal(logs.length, 1)  // the same focus logs once
  ctx.dispose()
})

test('orca context: no readContext call when Orca does not offer it; no capability settles at once', async () => {
  const calls: string[] = []
  const ctx = new OrcaContext(contextHost(calls, null, false).host)
  ctx.start()
  await new Promise((r) => setTimeout(r, 20))
  assert.ok(!calls.includes('workspace.readContext'))
  ctx.dispose()
  const none = new OrcaContext({ ...contextHost([], null).host, granted: [] })
  none.start()
  assert.equal(await none.firstFocus, null)
})

test('orca context: the host log hides ssh targets', () => {
  assert.equal(hostLabel('ssh:devbox'), 'ssh:…')
  assert.equal(hostLabel('runtime:1234'), 'runtime:1234')
  assert.equal(hostLabel(null), 'none')
})
