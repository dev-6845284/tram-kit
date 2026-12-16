// The environment and arguments ssh gets: Windows OpenSSH exits 255 without a word when
// ProgramData is missing, and Orca's worker environment leaves it out.
import { assert, test } from 'orca/testing'
import { envGet, envReport, sshEnv } from './ssh-env'
import { fingerprintCommand, spawnOptions, sshArgs } from './ssh'

// What Orca 1.4.304 passes a worker on Windows (its allowlist), with made-up values.
const orcaWorkerEnv = {
  PATH: 'C:\\Windows\\system32;C:\\Windows', USERPROFILE: 'C:\\Users\\someone', USERNAME: 'someone',
  SystemRoot: 'C:\\WINDOWS', SYSTEMDRIVE: 'C:', WINDIR: 'C:\\WINDOWS', COMSPEC: 'C:\\WINDOWS\\system32\\cmd.exe',
  APPDATA: 'C:\\Users\\someone\\AppData\\Roaming', ELECTRON_RUN_AS_NODE: '1'
}

test('Windows: fills in ProgramData and the home variables Orca leaves out', () => {
  const env = sshEnv(orcaWorkerEnv, 'win32', 'C:\\Users\\fallback')
  assert.equal(env.ProgramData, 'C:\\ProgramData')
  assert.equal(env.HOMEDRIVE, 'C:')
  assert.equal(env.HOMEPATH, '\\Users\\someone')
  // what is there stays, under its own name: no second PATH or SystemRoot in another case
  assert.equal(env.PATH, orcaWorkerEnv.PATH)
  assert.equal(env.SystemRoot, 'C:\\WINDOWS')
  assert.equal(env.USERPROFILE, 'C:\\Users\\someone')
  assert.equal(Object.keys(env).filter((k) => k.toUpperCase() === 'SYSTEMROOT').length, 1)
  assert.equal(Object.keys(env).filter((k) => k.toUpperCase() === 'COMSPEC').length, 1)
  assert.equal(envReport(env, 'win32'), 'has ProgramData,SystemRoot,SystemDrive,WINDIR,USERPROFILE,HOMEDRIVE,HOMEPATH,PATH,ComSpec; missing SSH_AUTH_SOCK')
})

test('Windows: sane fallbacks from almost nothing, and existing values win', () => {
  const env = sshEnv({ SYSTEMDRIVE: 'D:' }, 'win32', 'D:\\Users\\me')
  assert.equal(env.ProgramData, 'D:\\ProgramData')
  assert.equal(env.SystemRoot, 'D:\\Windows')
  assert.equal(env.WINDIR, 'D:\\Windows')
  assert.equal(env.ComSpec, 'D:\\Windows\\System32\\cmd.exe')
  assert.equal(env.USERPROFILE, 'D:\\Users\\me')
  assert.equal(env.HOMEPATH, '\\Users\\me')
  const kept = sshEnv({ PROGRAMDATA: 'E:\\Data', ALLUSERSPROFILE: 'F:\\x' }, 'win32', '')
  assert.equal(kept.ProgramData, undefined)
  assert.equal(envGet(kept, 'ProgramData', 'win32'), 'E:\\Data')
  assert.equal(sshEnv({ ALLUSERSPROFILE: 'F:\\All' }, 'win32', '').ProgramData, 'F:\\All')
  assert.equal(sshEnv({}, 'win32', '').HOMEPATH, undefined)
})

test('elsewhere the environment is passed through unchanged', () => {
  const env = sshEnv({ PATH: '/usr/bin', HOME: '/home/me', SSH_AUTH_SOCK: '/run/agent' }, 'linux', '/home/me')
  assert.deepEqual(env, { PATH: '/usr/bin', HOME: '/home/me', SSH_AUTH_SOCK: '/run/agent' })
  assert.equal(envGet({ path: '/x' }, 'PATH', 'linux'), undefined)
  assert.equal(envGet({ path: 'C:\\x' }, 'PATH', 'win32'), 'C:\\x')
  assert.match(envReport({}, 'linux'), /^has \(none\); missing ProgramData,/)
})

test('ssh runs without a shell; the remote command is only `sh -s`, the script goes on stdin', () => {
  const command = fingerprintCommand("/v/it's")
  const args = sshArgs('me@box')
  assert.equal(args.length, 12)
  assert.equal(args.at(-1), 'sh -s')
  assert.ok(!args.includes(command))
  const options = spawnOptions({ timeout: 5 }, { PATH: '/bin' }) as Record<string, unknown>
  assert.equal(options.shell, undefined)
  assert.equal(options.windowsVerbatimArguments, undefined)
  assert.equal(options.stdio, undefined) // execFile pipes stderr, so its message reaches the log
  assert.equal(options.timeout, 5)
  assert.deepEqual(options.env, { PATH: '/bin' })
})
