// Runs src/worker/index.ts over a mock host, with test/fake-tm.mjs standing in for `tm` and a
// temporary vault built from the synthetic fixture (no real vault data). The home folder is an
// empty temporary one, so tm-route's ~/.taskmem/route.json on the test machine is never read
// (with `auto` it would point the worker at a real vault over SSH).
import { copyFileSync, linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { afterEach, assert, mockHost, mountWorker, test, type TestWorker } from 'orca/testing'
import type { GraphDoc } from '../contract'
import * as main from './index'

const here = dirname(fileURLToPath(import.meta.url))
const FAKE_TM = join(here, '../../test/fake-tm.mjs')
const FIXTURE = join(here, '../../test/fixtures/graph.json')
const doc = JSON.parse(readFileSync(FIXTURE, 'utf8')) as GraphDoc

const savedEnv = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, NODE_OPTIONS: process.env.NODE_OPTIONS }
let vault = ''
let home = ''
let worker: TestWorker | undefined

/**
 * The tmPath setting that runs test/fake-tm.mjs, under a file named `tm` (the worker runs only a
 * command named tm or taskmem). Elsewhere a symlink to the script (its shebang starts node).
 * Windows starts only .exe and .com files without a shell (the script fails with EFTYPE), so there
 * it is node itself, linked or copied as tm.exe, with test/fake-tm-win.mjs preloaded through
 * NODE_OPTIONS (the worker passes its environment on to tm) to turn `tm export graph …` into the fake.
 */
let tmDir = ''
function fakeTm(): string {
  if (!tmDir) tmDir = mkdtempSync(join(tmpdir(), 'tram-tm-'))
  const tm = join(tmDir, process.platform === 'win32' ? 'tm.exe' : 'tm')
  try {
    if (process.platform !== 'win32') symlinkSync(FAKE_TM, tm)
    else {
      try { linkSync(process.execPath, tm) } catch { copyFileSync(process.execPath, tm) }
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
  }
  if (process.platform === 'win32') process.env.NODE_OPTIONS = `--import=${pathToFileURL(join(here, '../../test/fake-tm-win.mjs')).href}`
  return tm
}

function restoreEnv(): void {
  for (const [name, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[name]
    else process.env[name] = value
  }
}

function makeVault(): string {
  const dir = mkdtempSync(join(tmpdir(), 'tram-vault-'))
  mkdirSync(join(dir, 'TaskMem'))
  mkdirSync(join(dir, 'Projects'))
  writeFileSync(join(dir, 'graph.json'), JSON.stringify(doc))
  const fact = doc.nodes.find((n) => n.kind === 'fact')!
  mkdirSync(join(dir, dirname(fact.path)), { recursive: true })
  writeFileSync(join(dir, fact.path), '---\nkind: fact\ntitle: x\n---\n# Heading\n\nBody with [[other]] link.\n')
  return dir
}

type StartOptions = { results?: Record<string, unknown>; route?: object }

/**
 * Mounts the worker in an empty temporary home, with `route` as its tm-route route.json when given;
 * `results` are canned host answers (mockHost).
 */
async function start(settings: Record<string, string | boolean>, { results, route }: StartOptions = {}): Promise<TestWorker> {
  home = mkdtempSync(join(tmpdir(), 'tram-home-'))
  if (route) {
    mkdirSync(join(home, '.taskmem'))
    writeFileSync(join(home, '.taskmem', 'route.json'), JSON.stringify(route))
  }
  process.env.HOME = home // os.homedir() reads HOME, on Windows USERPROFILE
  process.env.USERPROFILE = home
  const tmPath = settings.tmPath === FAKE_TM ? fakeTm() : settings.tmPath
  worker = await mountWorker(main, { host: mockHost({ settings: { ...settings, tmPath }, results }) })
  return worker
}

afterEach(async () => {
  await worker?.deactivate()
  worker = undefined
  restoreEnv()
  for (const dir of [vault, home]) if (dir) rmSync(dir, { recursive: true, force: true })
  vault = ''
  home = ''
})

test('reports unconfigured when tm is missing', async () => {
  const w = await start({ tmPath: '/nonexistent/tm', vault: '/nonexistent' })
  const status = await w.request('tram.status')
  assert.equal(status.phase, 'unconfigured')
  assert.match(status.message, /no executable/)
  assert.deepEqual(w.refusals, [])
})

test('exports and pages the graph', async () => {
  vault = makeVault()
  const w = await start({ tmPath: FAKE_TM, vault, realms: 'alpha, beta' })
  const status = await w.request('tram.status')
  assert.equal(status.phase, 'ready', status.message)
  assert.equal(status.stats?.nodes, doc.nodes.length)
  assert.deepEqual(JSON.parse(readFileSync(join(vault, 'args.json'), 'utf8')),
    ['export', 'graph', '--realm', 'alpha', '--realm', 'beta', '--archived'])
  let nodes = 0
  let edges = 0
  for (let page = 0; page < status.pages; page++) {
    const answer = await w.request('tram.page', { page, generated: status.generated! })
    nodes += answer.nodes.length
    edges += answer.edges.length
  }
  assert.equal(nodes, doc.nodes.length)
  assert.equal(edges, doc.edges.length)
  assert.deepEqual(w.posts.map((p) => p.event).filter((e) => e !== 'tram.context'), ['tram.status', 'tram.updated'])
  assert.deepEqual(w.refusals, [])
})

test('reads a note body without its frontmatter', async () => {
  vault = makeVault()
  const w = await start({ tmPath: FAKE_TM, vault })
  await w.request('tram.status')
  const fact = doc.nodes.find((n) => n.kind === 'fact')!
  const note = await w.request('tram.note', { key: fact.key })
  assert.equal(note.error, undefined)
  assert.match(note.body, /^# Heading/)
  assert.match(note.front, /kind: fact/)
  const missing = await w.request('tram.note', { key: doc.nodes.find((n) => n.kind === 'wave')!.key })
  assert.ok(missing.error)
})

test('Copy brief: runs tm task brief for a task note only and passes tm errors on', async () => {
  vault = makeVault()
  const w = await start({ tmPath: FAKE_TM, vault })
  await w.request('tram.status')
  const task = doc.nodes.find((n) => n.kind === 'task')!
  const brief = await w.request('tram.brief', { key: task.key })
  assert.equal(brief.error, undefined)
  assert.match(brief.text, new RegExp(`^# Brief: FAKE TASK[\\s\\S]*task_id="${task.key.slice(3)}"`))
  assert.deepEqual(JSON.parse(readFileSync(join(vault, 'args.json'), 'utf8')), ['task', 'brief', task.key.slice(3)])
  const fact = await w.request('tram.brief', { key: doc.nodes.find((n) => n.kind === 'fact')!.key })
  assert.equal(fact.error, 'Not a task in the graph.')
  assert.equal((await w.request('tram.brief', { key: 'pm:nope' })).error, 'Not a task in the graph.')
  assert.deepEqual(w.refusals, [])
})

test('turns a tm failure into a readable error and recovers on refresh', async () => {
  vault = makeVault()
  writeFileSync(join(vault, 'fail'), '')
  const w = await start({ tmPath: FAKE_TM, vault })
  const failed = await w.request('tram.status')
  assert.equal(failed.phase, 'error')
  assert.equal(failed.message, 'E_STATE: vault is locked')
  rmSync(join(vault, 'fail'))
  const ok = await w.request('tram.refresh')
  assert.equal(ok.phase, 'ready')
})

test('reads a tram.graph/2 export and names the side to update for a too-new one', async () => {
  vault = makeVault()
  const { stats: _s, warnings: _w, scope: _c, ...rest } = doc
  writeFileSync(join(vault, 'graph.json'), JSON.stringify({ ...rest, contract: 'tram.graph/2', producer: { vault_version: 2 } }))
  const w = await start({ tmPath: FAKE_TM, vault })
  const ok = await w.request('tram.status')
  assert.equal(ok.phase, 'ready', ok.message)
  assert.equal(ok.stats?.nodes, doc.nodes.length)
  writeFileSync(join(vault, 'graph.json'), JSON.stringify({ ...doc, contract: 'tram.graph/3' }))
  const failed = await w.request('tram.refresh')
  assert.equal(failed.phase, 'error')
  assert.match(failed.message, /tram\.graph\/3, newer than this TRAM Kit reads.*update TRAM Kit/)
})

test('rejects a page from an older snapshot', async () => {
  vault = makeVault()
  const w = await start({ tmPath: FAKE_TM, vault })
  await w.request('tram.status')
  await assert.rejects(w.request('tram.page', { page: 0, generated: 'old' }), (e: unknown) => (e as { code?: string }).code === 'conflict')
})

test('context reports what Orca allows, with no project when no workspace is focused', async () => {
  vault = makeVault()
  const w = await start({ tmPath: FAKE_TM, vault })
  const view = await w.request('tram.context')
  assert.equal(view.project, null)
  assert.deepEqual(view.agents, {})
  assert.equal(typeof view.workspace, 'boolean')
  assert.deepEqual(w.refusals, [])
})

test('self-check: the mock host passes and the panel can read the report', async () => {
  const w = await start({ tmPath: '/nonexistent/tm', vault: '/nonexistent' })
  const report = await w.request('tram.compat')
  assert.equal(report.fatal, false, report.problems.join('; '))
  assert.deepEqual(report.problems, [])
})

test('with Follow workspace the first export waits for the focused workspace', async () => {
  // start() gives an empty home, so tm-route's route.json on this computer cannot leak in.
  const w = await start(
    { source: 'auto', tmPath: '/nonexistent/tm', vault: '/nonexistent', sshHost: 'vault-host.example', remoteVault: '/srv/vault' },
    { results: {
      'workspace.readContext': { workspaceId: 'uuid-3::/home/someone', branch: '', displayName: '~', terminals: [] },
      'workspace.list': () => new Promise((resolve) => setTimeout(() => resolve({
        workspaces: [{ id: 'uuid-4::C:/Users/someone', kind: 'folder', name: '~', path: 'C:/Users/someone', branch: '', hostId: 'local' }], truncated: false
      }), 300))
    } }
  )
  const status = await w.request('tram.status')
  // Neither side is set up, so the message names the side chosen first: the SSH host.
  assert.equal(status.phase, 'unconfigured')
  assert.match(status.message, /TaskMem command on vault-host\.example/)
  assert.ok(w.host.callsOf('workspace.readContext').length >= 1)
  assert.ok(w.logs.some((l) => l === 'workspace host: none, id not listed, truncated false -> remote'), w.logs.join('\n'))
})

test('the status carries the vault-split warning when tm-route sends agents to the other vault', async () => {
  // route.json sends this computer's agents to the SSH host, while the panel reads this computer.
  vault = makeVault()
  const w = await start({ source: 'local', tmPath: FAKE_TM, vault }, { route: { mode: 'remote', remote: { host: 'vault-host.example' } } })
  const status = await w.request('tram.status')
  assert.equal(status.source, 'local')
  assert.equal(status.split?.level, 'notice')
  assert.match(status.split?.text ?? '', /write to the SSH host's vault \(tm-route mode remote\); this panel shows this computer's vault$/)
  assert.ok(!(status.split?.text ?? '').includes('vault-host'), 'the warning never names the host')
})

test('the worker opens nothing in Orca: no link-out handlers, no workspace:write calls', async () => {
  const w = await start({ tmPath: '/nonexistent/tm', vault: '/nonexistent' })
  const view = await w.request('tram.context')
  assert.ok(!('links' in view))
  await assert.rejects(w.request('tram.openTasks'))
  await assert.rejects(w.request('tram.openWorkspace', { sessions: ['nobody'] }))
  assert.deepEqual([...w.host.callsOf('commands.run'), ...w.host.callsOf('workspace.open')], [])
})

test('the status bar item hides while idle, then counts the agent waiting for a person', async () => {
  const w = await start({ tmPath: '/nonexistent/tm', vault: '/nonexistent' }, { results: {
    'agents.list': { agents: [{ terminalId: 't-1', title: null, sessionId: 'sess-1', state: 'waiting', agent: 'claude', stateStartedAt: 1 }] },
    'workspace.list': { workspaces: [], truncated: false }
  } })
  await new Promise((resolve) => setTimeout(resolve, 1_300))
  const updates = w.host.callsOf('statusBar.update') as { id: string; text: string; tone: string; visible: boolean; tooltip: string }[]
  const last = updates[updates.length - 1]
  assert.ok(last, 'statusBar.update was called')
  assert.equal(last.id, 'agents')
  assert.equal(last.text, '1 waiting')
  assert.equal(last.tone, 'warning')
  assert.equal(last.visible, true)
  assert.match(last.tooltip, /^TRAM Kit agents: 1 waiting\nWaiting: no TaskMem task · claude/)
  assert.ok(updates.length <= 2, `rate-limited: ${updates.length} updates`)
  assert.deepEqual(w.refusals, [])
})
