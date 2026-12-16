// The SSH source: quoting, path containment, argument safety, and a run through a fake `ssh`
// (test/fake-ssh.sh) that executes the remote command locally against a synthetic vault.
import { spawnSync } from 'node:child_process'
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { test as nodeTest } from 'node:test'
import { fileURLToPath } from 'node:url'
import { afterEach, assert, test } from 'orca/testing'
import type { GraphDoc } from '../contract'
import { DEFAULT_CONFIG, withRoute } from './config'
import { hostKind } from './orca-context'
import { resolveSource } from './source'
import { exportCommand, findSsh, fingerprintCommand, noteCommand, readRemoteBrief, readRemoteNote, remoteNotePath, runRemoteExport, shellQuote, sshArgs, sshFailure } from './ssh'

const here = dirname(fileURLToPath(import.meta.url))
const doc = JSON.parse(readFileSync(join(here, '../../test/fixtures/graph.json'), 'utf8')) as GraphDoc
const config = { ...DEFAULT_CONFIG }
let dir = ''
const savedPath = process.env.PATH

afterEach(() => {
  process.env.PATH = savedPath
  if (dir) rmSync(dir, { recursive: true, force: true })
  dir = ''
})

test('quotes remote words, keeping ~/ expandable', () => {
  assert.equal(shellQuote("it's here"), `'it'\\''s here'`)
  assert.equal(shellQuote('~/bin/tm'), `"$HOME"/'bin/tm'`)
  assert.equal(shellQuote('$(rm -rf /)'), `'$(rm -rf /)'`)
  assert.match(exportCommand({ host: 'h', tm: '/t m', vault: '/v' }, ['a b'], true), /^TASKMEM_VAULT='\/v' '\/t m' 'export' 'graph' '--realm' 'a b' '--archived' <\/dev\/null$/)
  assert.match(fingerprintCommand('/v'), /^find '\/v\/TaskMem' '\/v\/Projects' /)
  assert.match(noteCommand('/v', '/v/a.md'), /^v=\$\(realpath '\/v'\) && p=\$\(realpath '\/v\/a.md'\) && case "\$p" in "\$v"\/\*\) exec head -c \d+ "\$p"/)
})

// A POSIX sh runs the script (ssh's `sh -s`); Windows CI has no sh on the worker's PATH.
const NO_SH = process.platform === 'win32' && 'needs a POSIX sh'

nodeTest('quoted words come back unchanged from sh -s: quotes, spaces, $, backticks, backslashes', { skip: NO_SH }, () => {
  const words = ["it's", 'two  spaces', '$HOME and ${PATH}', '`id` $(id)', '"double" \\back', "'", "''", '*', '-n', 'tab\there', 'new\nline', '~not/home', 'ünï']
  const script = `printf '%s\\0' ${words.map(shellQuote).join(' ')}\n`
  const out = spawnSync('sh', ['-s'], { input: script, encoding: 'utf8' })
  assert.equal(out.status, 0, out.stderr)
  assert.deepEqual(out.stdout.split('\0').slice(0, -1), words)
  const home = spawnSync('sh', ['-s'], { input: `printf '%s' ${shellQuote("~/a b'c")}\n`, encoding: 'utf8', env: { HOME: "/h o'me" } })
  assert.equal(home.stdout, "/h o'me/a b'c")
})

test('note paths stay inside the remote vault', () => {
  assert.equal(remoteNotePath('/v', 'TaskMem/a.md'), '/v/TaskMem/a.md')
  assert.equal(remoteNotePath('/v', 'TaskMem\\b.md'), '/v/TaskMem/b.md')
  assert.equal(remoteNotePath('/v', '../x.md'), null)
  assert.equal(remoteNotePath('/v', 'a/../../x.md'), null)
  assert.equal(remoteNotePath('/v', '/etc/x.md'), null)
  assert.equal(remoteNotePath('/v', 'TaskMem/a.txt'), null)
})

test('ssh never prompts, needs a known host key, and refuses hosts that are not plain names', () => {
  const args = sshArgs('me@box')
  assert.ok(args.includes('BatchMode=yes'))
  assert.ok(args.includes('StrictHostKeyChecking=yes'))
  assert.deepEqual(args.slice(-3), ['--', 'me@box', 'sh -s'])
  for (const bad of ['', '-oProxyCommand=x', 'a b', 'box:22', 'ssh://box', "bo'x", 'box;id', 'a@-b', '@box', 'box\n']) {
    assert.throws(() => sshArgs(bad), /not a plain SSH host/)
  }
  assert.ok(!args.includes('-v'))
  const verbose = sshArgs('me@box', true)
  assert.ok(verbose.includes('-v') && verbose.indexOf('-v') < verbose.indexOf('--'))
  assert.equal(findSsh('linux', {}), 'ssh')
  assert.equal(findSsh('win32', { SystemRoot: join(tmpdir(), 'no-such-windows') }), 'ssh')
})

test('an SSH host needs both remote paths', () => {
  const found = resolveSource({ ...config, source: 'remote', sshHost: 'box' })
  assert.ok('missing' in found && found.missing.length === 2)
  const ok = resolveSource({ ...config, source: 'remote', sshHost: 'box', remoteTmPath: '~/tm', remoteVault: '/v/' })
  assert.ok('source' in ok && ok.source.sshHost === 'box' && ok.source.vault === '/v')
})

test('auto follows the focused workspace host and falls back to what is set up', () => {
  const both = { ...config, tmPath: '/no/such/tm', sshHost: 'box', remoteTmPath: 'tm', remoteVault: '/v' }
  const remote = resolveSource(both, 'remote')
  assert.ok('source' in remote && remote.source.sshHost === 'box')
  // local is not set up here (no such tm): auto falls back to the SSH host, `local` does not
  const fallback = resolveSource(both, 'local')
  assert.ok('source' in fallback && fallback.source.sshHost === 'box')
  assert.ok('missing' in resolveSource({ ...both, source: 'local' }, 'remote'))
  assert.equal(hostKind('local'), 'local')
  assert.equal(hostKind(null), 'local')
  assert.equal(hostKind('ssh:box'), 'remote')
  assert.equal(hostKind('runtime:abc'), 'remote')
})

test('blank settings come from tm-route\'s config', () => {
  const route = { local: { vault: 'C:\\Users\\me\\TaskMem Vault' }, remote: { host: 'me@box', tm: '/t', vault: '/v' } }
  const filled = withRoute({ ...config, remoteVault: '/mine' }, route)
  assert.equal(filled.vault, 'C:\\Users\\me\\TaskMem Vault')
  assert.equal(filled.sshHost, 'me@box')
  assert.equal(filled.remoteTmPath, '/t')
  assert.equal(filled.remoteVault, '/mine')
})

test('on Windows the built-in OpenSSH in System32 is used even when PATH has another ssh', () => {
  dir = mkdtempSync(join(tmpdir(), 'tram-root-'))
  const builtIn = `${dir}\\System32\\OpenSSH\\ssh.exe` // a file name with backslashes elsewhere
  if (process.platform === 'win32') mkdirSync(join(dir, 'System32', 'OpenSSH'), { recursive: true })
  writeFileSync(builtIn, '')
  assert.equal(findSsh('win32', { SystemRoot: dir, PATH: join(dir, 'bin') }), builtIn)
})

// The fake ssh below is a POSIX sh script found on PATH. Windows cannot run it: the worker starts
// ssh with execFile and no shell (so the remote command stays one argument), which there starts
// only a real .exe (a script fails with EFTYPE, and node cannot stand in, since it refuses ssh's
// `-o` options), and findSsh takes System32's ssh.exe ahead of PATH (the test above), so a real
// ssh would try to reach the host. The remote side is a POSIX machine in any case.
const NO_FAKE_SSH = process.platform === 'win32' && 'Windows starts only a real ssh.exe without a shell; see above'

nodeTest('exports and reads a note through ssh', { skip: NO_FAKE_SSH }, async () => {
  dir = mkdtempSync(join(tmpdir(), 'tram-ssh-'))
  const bin = join(dir, 'bin')
  const vault = join(dir, "my 'vault $HOME `id`")
  mkdirSync(bin)
  copyFileSync(join(here, '../../test/fake-ssh.sh'), join(bin, 'ssh'))
  chmodSync(join(bin, 'ssh'), 0o755)
  mkdirSync(join(vault, 'TaskMem'), { recursive: true })
  mkdirSync(join(vault, 'Projects'))
  writeFileSync(join(vault, 'graph.json'), JSON.stringify(doc))
  writeFileSync(join(vault, 'TaskMem', 'n.md'), '---\nkind: fact\n---\nHello\n')
  process.env.PATH = `${bin}${delimiter}${savedPath}`
  const remote = { host: 'box', tm: join(here, '../../test/fake-tm.mjs'), vault }
  const realms = ["it's", '$(id)', '`id`', 'a b']
  const got = await runRemoteExport(remote, realms, true)
  assert.equal(got.nodes.length, doc.nodes.length)
  const args = JSON.parse(readFileSync(join(vault, 'args.json'), 'utf8')) as string[]
  assert.deepEqual(args.filter((_a, i) => args[i - 1] === '--realm'), realms)
  const note = await readRemoteNote(remote, 'TaskMem/n.md')
  assert.equal(note.body, 'Hello\n')
  assert.equal(note.front, 'kind: fact')
  await assert.rejects(readRemoteNote(remote, '../x.md'))
  // a symlink inside the vault that points outside it is refused on the remote side
  writeFileSync(join(dir, 'secret.md'), 'outside\n')
  symlinkSync(join(dir, 'secret.md'), join(vault, 'TaskMem', 'link.md'))
  await assert.rejects(readRemoteNote(remote, 'TaskMem/link.md'), /not a note inside the vault/)
  symlinkSync(join(vault, 'TaskMem', 'n.md'), join(vault, 'TaskMem', 'inner.md'))
  assert.equal((await readRemoteNote(remote, 'TaskMem/inner.md')).body, 'Hello\n')
  // Copy brief over the same `sh -s`: tm's own text, and tm's error envelope turned into one line
  assert.match(await readRemoteBrief(remote, 'abc123'), /^# Brief: FAKE TASK[\s\S]*task_id="abc123"/)
  await assert.rejects(readRemoteBrief(remote, 'nope'), /E_NOT_FOUND: task nope not found/)
  await assert.rejects(readRemoteBrief(remote, '$(id)'), /not a task id/)
})

test('sshFailure: one line with the reason and the exit status, never the whole command', () => {
  assert.equal(sshFailure({ code: 255 }, ''), 'no message on stderr (exit 255)')
  assert.equal(sshFailure({ code: 255 }, 'debug\nssh: connect to host box port 22: Connection timed out\n'),
    'ssh: connect to host box port 22: Connection timed out (exit 255)')
  assert.equal(sshFailure({ killed: true, signal: 'SIGTERM' }, ''), 'no message on stderr (timed out)')
})
