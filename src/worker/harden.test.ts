// The hardening of the settings the panel can write (guard.ts, source-log.ts) and of file reads
// through symlinks (notes.ts, watch.ts). Synthetic folders only.
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test as nodeTest } from 'node:test'
import { assert, test } from 'orca/testing'
import type { Status } from '../protocol'
import { DEFAULT_CONFIG, findTm } from './config'
import { Controller } from './controller'
import { remoteProblems, remoteTmOk, remoteVaultOk, sshHostOk, tmNameOk } from './guard'
import { readNote } from './notes'
import { resolveSource } from './source'
import { SourceLog } from './source-log'
import { watchRoot } from './watch'

const dir = mkdtempSync(join(tmpdir(), 'tram-harden-'))
after(() => rmSync(dir, { recursive: true, force: true }))

/** Whether this machine lets the tests make symlinks (Windows needs a privilege or developer mode). */
function canSymlink(): boolean {
  try {
    symlinkSync(join(dir, 'nowhere'), join(dir, 'probe-link'))
    return true
  } catch {
    return false
  }
}
const NO_SYMLINKS = !canSymlink() && 'symlinks need a privilege here'

test('tm must be named tm or taskmem', () => {
  for (const ok of ['/a/tm', '/a/taskmem', '~/x/tm']) assert.ok(tmNameOk(ok, 'linux'), ok)
  for (const bad of ['/bin/sh', '/a/tm.sh', '/a/xtm', '/usr/bin/python3']) assert.ok(!tmNameOk(bad, 'linux'), bad)
  for (const ok of ['C:\\t\\tm.exe', 'C:\\t\\TM.EXE', 'C:\\t\\taskmem.com']) assert.ok(tmNameOk(ok, 'win32'), ok)
  for (const bad of ['C:\\Windows\\System32\\cmd.exe', 'C:\\t\\tm.exe.bat']) assert.ok(!tmNameOk(bad, 'win32'), bad)
})

nodeTest('a tm setting is refused when its name is wrong or anyone may write it', { skip: process.platform === 'win32' && 'POSIX modes' }, () => {
  const sh = join(dir, 'sh')
  const tm = join(dir, 'tm')
  for (const f of [sh, tm]) writeFileSync(f, '')
  chmodSync(sh, 0o755)
  chmodSync(tm, 0o755)
  assert.equal(findTm(tm), tm)
  assert.equal(findTm(sh), '')
  chmodSync(tm, 0o757)
  assert.equal(findTm(tm), '')
  chmodSync(tm, 0o755)
  const found = resolveSource({ ...DEFAULT_CONFIG, source: 'local', tmPath: sh, vault: dir })
  assert.ok('missing' in found && /must be a file named tm or taskmem/.test(found.missing[0] ?? ''), JSON.stringify(found))
})

test('SSH host, remote tm and remote vault must be plain values', () => {
  for (const ok of ['box', 'me@box', 'my_alias', 'host.example.org', '10.0.0.2', 'me.name@box-1']) assert.ok(sshHostOk(ok), ok)
  for (const bad of ['', '-oProxyCommand=sh', 'box -p 2', 'box:22', '[::1]', "b'x", 'a@b@c', '@box', 'x'.repeat(256)]) {
    assert.ok(!sshHostOk(bad), bad)
  }
  for (const ok of ['tm', 'taskmem', '/opt/tm', '~/venv/bin/tm', '/my dir/tm']) assert.ok(remoteTmOk(ok), ok)
  for (const bad of ['sh', '/bin/sh', 'bin/tm', '~/tm.sh', '/a/tm\n', '$(id)/tm']) assert.ok(!remoteTmOk(bad), bad)
  for (const ok of ['/srv/vault', '~', '~/Documents/Obsidian Vault']) assert.ok(remoteVaultOk(ok), ok)
  for (const bad of ['vault', '../v', '/v\nx']) assert.ok(!remoteVaultOk(bad), bad)
  assert.deepEqual(remoteProblems('', '', ''), [])
  assert.equal(remoteProblems('-oX', 'sh', 'v').length, 3)
  const found = resolveSource({ ...DEFAULT_CONFIG, source: 'remote', sshHost: 'box', remoteTmPath: '/bin/sh', remoteVault: '/v' })
  assert.ok('missing' in found && /must be named tm or taskmem/.test(found.missing.join()), JSON.stringify(found))
})

test('the source log notes first uses in the log and changes in the status line', () => {
  const lines: string[] = []
  const log = new SourceLog((m) => lines.push(m), () => new Date(2026, 11, 13, 9, 5))
  log.use({ tmPath: '/a/tm', vault: '/v', sshHost: '' })
  log.use({ tmPath: '/a/tm', vault: '/v', sshHost: '' })
  assert.equal(lines.length, 2)
  assert.equal(log.notice, '')
  log.use({ tmPath: 'tm', vault: '/rv', sshHost: 'box' })  // first use of the SSH side: logged only
  assert.equal(log.notice, '')
  log.use({ tmPath: '/b/tm', vault: '/v', sshHost: '' })
  assert.equal(log.notice, 'TaskMem command changed at 09:05 (see the plugin log)')
  log.use({ tmPath: 'tm', vault: '/rv', sshHost: 'other' })
  assert.equal(log.notice, 'SSH host changed at 09:05; TaskMem command changed at 09:05 (see the plugin log)')
  assert.ok(lines.includes('source changed: SSH host "box" -> "other"'), lines.join('\n'))
})

test('controller: a changed tm reaches the status as sourceChange', async () => {
  const vault = join(dir, 'cv')
  mkdirSync(join(vault, 'TaskMem'), { recursive: true })
  const tms = ['one', 'two'].map((d) => {
    mkdirSync(join(dir, d))
    const tm = join(dir, d, process.platform === 'win32' ? 'tm.exe' : 'tm')
    writeFileSync(tm, '')
    chmodSync(tm, 0o755)
    return tm
  })
  let tmPath = tms[0]
  const lines: string[] = []
  const doc = { contract: 'tram.graph/1', generated: 'g', scope: { realms: null, archived: true }, realms: [], nodes: [], edges: [],
    stats: { nodes: 0, edges: 0, unresolved: 0, ms: 1 }, warnings: [] }
  const ctl = new Controller({
    settings: { get: async () => ({ source: 'local', tmPath, vault }) }, post: (_e: string, _s: Status) => {}, log: (m) => lines.push(m),
    readRoute: () => ({ local: {}, remote: {} })
  }, async () => doc as never)
  try {
    assert.equal((await ctl.refresh()).sourceChange, undefined)
    tmPath = tms[1]
    const status = await ctl.refresh()
    assert.match(status.sourceChange ?? '', /^TaskMem command changed at \d\d:\d\d/)
    assert.ok(lines.some((l) => l.startsWith('source changed: TaskMem command')))
  } finally {
    ctl.dispose()
  }
})

nodeTest('a note read follows a symlink only to a target inside the vault', { skip: NO_SYMLINKS }, async () => {
  const vault = join(dir, 'vault')
  mkdirSync(join(vault, 'TaskMem'), { recursive: true })
  writeFileSync(join(dir, 'outside.md'), 'secret\n')
  writeFileSync(join(vault, 'TaskMem', 'real.md'), 'inside\n')
  symlinkSync(join(dir, 'outside.md'), join(vault, 'TaskMem', 'out.md'))
  symlinkSync(join(vault, 'TaskMem', 'real.md'), join(vault, 'TaskMem', 'in.md'))
  symlinkSync(dir, join(vault, 'TaskMem', 'up'), 'dir')
  await assert.rejects(readNote(vault, 'TaskMem/out.md'), /not a note inside the vault/)
  await assert.rejects(readNote(vault, 'TaskMem/up/outside.md'), /not a note inside the vault/)
  assert.equal((await readNote(vault, 'TaskMem/in.md')).body, 'inside\n')
  // a vault reached through a symlink still works: both sides are compared by real path
  symlinkSync(vault, join(dir, 'vault-link'), 'dir')
  assert.equal((await readNote(join(dir, 'vault-link'), 'TaskMem/real.md')).body, 'inside\n')
})

nodeTest('a watched folder that leads outside the vault is skipped', { skip: NO_SYMLINKS }, () => {
  const vault = join(dir, 'wvault')
  mkdirSync(join(vault, 'TaskMem'), { recursive: true })
  mkdirSync(join(dir, 'elsewhere'))
  symlinkSync(join(dir, 'elsewhere'), join(vault, 'Projects'), 'dir')
  assert.ok(watchRoot(vault, 'TaskMem'))
  assert.equal(watchRoot(vault, 'Projects'), null)
})
