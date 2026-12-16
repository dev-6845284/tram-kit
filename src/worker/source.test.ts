// Which vault each Vault setting reads, for every place the focused workspace can run and every
// tm-route mode; and how tm-route's `mode` is read. Synthetic folders only.
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after } from 'node:test'
import { assert, test } from 'orca/testing'
import type { Config, SourceMode } from '../protocol'
import { DEFAULT_CONFIG, readRoute } from './config'
import { NO_SSH_HOST, resolveSource } from './source'

const dir = mkdtempSync(join(tmpdir(), 'tram-source-'))
after(() => rmSync(dir, { recursive: true, force: true }))

const tm = join(dir, process.platform === 'win32' ? 'tm.exe' : 'tm')
writeFileSync(tm, '')
chmodSync(tm, 0o755)
mkdirSync(join(dir, 'vault', 'TaskMem'), { recursive: true })

const LOCAL = { tmPath: tm, vault: join(dir, 'vault') }
const REMOTE = { sshHost: 'vault-host.example', remoteTmPath: '/opt/tm', remoteVault: '/srv/vault' }
const noExport = async () => { throw new Error('not run') }

type Host = 'local' | 'remote' | null
type RouteMode = 'local' | 'remote' | undefined

function side(config: Partial<Config>, host: Host, routeMode: RouteMode): string {
  const found = resolveSource({ ...DEFAULT_CONFIG, ...config }, host, noExport, routeMode)
  if (!('source' in found)) return 'missing'
  return found.source.sshHost ? 'remote' : 'local'
}

// [setting, workspace host, route mode, vault read]; both sides set up.
const TABLE: [SourceMode, Host, RouteMode, 'local' | 'remote'][] = [
  ['auto', 'remote', undefined, 'remote'],
  ['auto', 'remote', 'local', 'remote'],
  ['auto', 'remote', 'remote', 'remote'],
  ['auto', 'local', undefined, 'local'],
  ['auto', 'local', 'local', 'local'],
  ['auto', 'local', 'remote', 'remote'],
  ['auto', null, undefined, 'local'],
  ['auto', null, 'local', 'local'],
  ['auto', null, 'remote', 'remote']
]
for (const fixed of ['local', 'remote'] as const) {
  for (const host of ['local', 'remote', null] as const) {
    for (const mode of [undefined, 'local', 'remote'] as const) TABLE.push([fixed, host, mode, fixed])
  }
}

test('resolveSource: every setting × workspace host × route mode', () => {
  for (const [source, host, mode, want] of TABLE) {
    assert.equal(side({ source, ...LOCAL, ...REMOTE }, host, mode), want, `${source} / ${host} / ${mode}`)
  }
})

test('resolveSource: auto falls back to the side that is set up; local and remote do not', () => {
  assert.equal(side({ source: 'auto', ...LOCAL }, 'remote', 'remote'), 'local')
  assert.equal(side({ source: 'auto', ...REMOTE, tmPath: join(dir, 'none') }, 'local', 'local'), 'remote')
  assert.equal(side({ source: 'remote', ...LOCAL }, 'local', 'local'), 'missing')
  assert.equal(side({ source: 'local', ...REMOTE, tmPath: join(dir, 'none') }, 'remote', 'remote'), 'missing')
})

const missing = (config: Partial<Config>, host: Host) => {
  const found = resolveSource({ ...DEFAULT_CONFIG, ...config }, host, noExport, undefined)
  if ('source' in found) throw new Error('expected a missing source')
  return found
}

test('resolveSource: an Orca remote workspace with no SSH set up reads this computer, or reports its problems', () => {
  // Orca connected to another machine (workspace host 'remote'), vault on this computer: auto falls back to it.
  assert.equal(side({ source: 'auto', ...LOCAL }, 'remote', undefined), 'local')
  // Neither side set up and no SSH host: this computer's problems, for the form's "This computer" fields.
  const none = missing({ source: 'auto', tmPath: join(dir, 'none') }, 'remote')
  assert.equal(none.side, 'local')
  assert.ok(!none.missing.includes(NO_SSH_HOST))
  // An SSH host is set but incomplete: the SSH side's problems.
  const half = missing({ source: 'auto', tmPath: join(dir, 'none'), sshHost: 'vault-host.example' }, 'remote')
  assert.equal(half.side, 'remote')
  assert.match(half.missing.join('; '), /TaskMem command on vault-host\.example/)
})

test('resolveSource: the SSH button with no SSH host explains both header buttons', () => {
  const found = missing({ source: 'remote', ...LOCAL }, 'local')
  assert.equal(found.side, 'remote')
  assert.deepEqual(found.missing, [NO_SSH_HOST])
  assert.match(NO_SSH_HOST, /separate from Orca's own remote connection/)
  assert.match(NO_SSH_HOST, /This computer/)
})

function routeWith(text: string | null): ReturnType<typeof readRoute> {
  const home = mkdtempSync(join(dir, 'home-'))
  if (text !== null) {
    mkdirSync(join(home, '.taskmem'))
    writeFileSync(join(home, '.taskmem', 'route.json'), text)
  }
  return readRoute(home)
}

test('readRoute: mode is local or remote; anything else is left out', () => {
  assert.equal(routeWith('{"mode":"remote","remote":{"host":"vault-host.example"}}').mode, 'remote')
  assert.equal(routeWith('{"mode":"local"}').mode, 'local')
  for (const bad of ['{"mode":"REMOTE"}', '{"mode":7}', '{"mode":"auto"}', '{}', 'not json']) {
    assert.equal(routeWith(bad).mode, undefined, bad)
  }
  assert.deepEqual(routeWith(null), { local: {}, remote: {} })
  assert.equal(routeWith('{"mode":"remote","remote":{"host":"vault-host.example"}}').remote.host, 'vault-host.example')
})
