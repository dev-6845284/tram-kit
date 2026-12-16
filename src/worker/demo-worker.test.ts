// Demo mode in the worker: it shows the demo only while storage says so, never runs or reads anything
// for it, and the HARDEN checks stay in force. Needs Orca's mockHost / mountWorker, so it runs only
// under `orca plugin test` (CI leaves it out, like worker.test.ts).
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, assert, mockHost, mountWorker, test, type TestWorker } from 'orca/testing'
import type { GraphDoc } from '../contract'
import { DEMO_AGENTS, DEMO_KEY } from './demo'
import * as main from './index'

const here = dirname(fileURLToPath(import.meta.url))
const FIXTURE = JSON.parse(readFileSync(join(here, '../../test/fixtures/graph.json'), 'utf8')) as GraphDoc
const savedHome = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE }
const dirs: string[] = []
let worker: TestWorker | undefined

const tempDir = (prefix: string) => {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(dir)
  return dir
}

async function start(settings: Record<string, string>, storage: Record<string, boolean> = {}): Promise<TestWorker> {
  const home = tempDir('tram-home-')  // empty: tm-route's route.json on this machine is never read
  process.env.HOME = home
  process.env.USERPROFILE = home
  worker = await mountWorker(main, { host: mockHost({ settings, storage }) })
  return worker
}

afterEach(async () => {
  await worker?.deactivate()
  worker = undefined
  for (const [name, value] of Object.entries(savedHome)) {
    if (value === undefined) delete process.env[name]
    else process.env[name] = value
  }
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

test('worker: TaskMem missing, the panel turns the demo on and off; storage remembers it', async () => {
  const w = await start({ tmPath: '/nonexistent/tm', vault: '/nonexistent' })
  assert.equal((await w.request('tram.status')).phase, 'unconfigured')
  const on = await w.request('tram.demo', { on: true })
  assert.equal(on.phase, 'ready')
  assert.equal(on.demo, true)
  assert.deepEqual([on.tmPath, on.vault, on.sshHost, on.source], ['', '', '', ''])
  assert.equal(on.split, undefined)
  assert.equal(w.host.data().storage[DEMO_KEY], true)
  const page = await w.request('tram.page', { page: 0, generated: on.generated! })
  assert.ok(page.nodes.every((n) => n.key.startsWith('demo-')))
  const task = page.nodes.find((n) => n.kind === 'task')!
  assert.match((await w.request('tram.note', { key: task.key })).body, /Demo data/)
  const brief = await w.request('tram.brief', { key: task.key })
  assert.equal(brief.demo, true)
  assert.match(brief.text, /^> \*\*Demo data\.\*\*[\s\S]*## TaskMem/)
  assert.deepEqual((await w.request('tram.context')).agents, DEMO_AGENTS)
  const off = await w.request('tram.demo', { on: false })
  assert.equal(off.phase, 'unconfigured')
  assert.equal(off.demo, undefined)
  assert.equal(w.host.data().storage[DEMO_KEY], false)
  assert.deepEqual((await w.request('tram.context')).agents, {})
  await assert.rejects(w.request('tram.page', { page: 0, generated: on.generated! }))
  assert.deepEqual(w.refusals, [])
})

test('worker: a remembered demo shows first; the guard still refuses a bad tm once the demo is left', async () => {
  const w = await start({ tmPath: '/usr/bin/python3', vault: '/nonexistent' }, { [DEMO_KEY]: true })
  const status = await w.request('tram.status')
  assert.equal(status.demo, true)
  assert.equal(status.phase, 'ready')
  const off = await w.request('tram.demo', { on: false })
  assert.equal(off.phase, 'unconfigured')
  assert.match(off.message, /must be a file named tm or taskmem/)
})

test('worker: while the demo is on, a working tm is never run; leaving shows the vault, not the demo', async () => {
  if (process.platform === 'win32') return  // the fake tm runs through a symlink here (worker.test.ts covers Windows tm)
  const vault = tempDir('tram-vault-')
  mkdirSync(join(vault, 'TaskMem'))
  mkdirSync(join(vault, 'Projects'))
  writeFileSync(join(vault, 'graph.json'), JSON.stringify(FIXTURE))
  const tm = join(tempDir('tram-tm-'), 'tm')
  symlinkSync(join(here, '../../test/fake-tm.mjs'), tm)
  const w = await start({ source: 'local', tmPath: tm, vault }, { [DEMO_KEY]: true })
  assert.equal((await w.request('tram.status')).demo, true)
  assert.equal(existsSync(join(vault, 'args.json')), false, 'tm did not run')
  const real = await w.request('tram.demo', { on: false })
  assert.equal(real.phase, 'ready', real.message)
  assert.equal(real.demo, undefined)
  assert.equal(real.stats?.nodes, FIXTURE.nodes.length)
  assert.equal(existsSync(join(vault, 'args.json')), true, 'tm ran once the demo was left')
})
