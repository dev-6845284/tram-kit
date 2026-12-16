// The environment ssh runs in. Orca starts plugin workers with an allowlisted environment that
// has no `ProgramData`, and Windows OpenSSH reads `%ProgramData%\ssh` before it sets up its
// stderr: without the variable ssh.exe exits 255 and prints nothing. So on Windows the worker
// fills in the variables ssh.exe needs when they are missing, and on a failure logs which ones
// it had (names only, never values).
import { execFile } from 'node:child_process'
import { homedir } from 'node:os'
import { win32 } from 'node:path'

type Env = NodeJS.ProcessEnv

/** Variables Windows OpenSSH and the Windows runtime it loads read from the environment. */
export const WINDOWS_SSH_VARS = ['ProgramData', 'SystemRoot', 'SystemDrive', 'WINDIR', 'USERPROFILE',
  'HOMEDRIVE', 'HOMEPATH', 'PATH', 'ComSpec', 'SSH_AUTH_SOCK'] as const

/** `name` in `env`; Windows names are case-insensitive. */
export function envGet(env: Env, name: string, platform = process.platform): string | undefined {
  if (platform !== 'win32') return env[name]
  const key = Object.keys(env).find((k) => k.toUpperCase() === name.toUpperCase())
  return key === undefined ? undefined : env[key]
}

/** The values to add on Windows: only those missing from `env`, derived from what is there. */
function windowsFill(env: Env, home: string): Record<string, string> {
  const has = (name: string) => Boolean(envGet(env, name, 'win32'))
  const drive = envGet(env, 'SystemDrive', 'win32') || 'C:'
  const root = envGet(env, 'SystemRoot', 'win32') || envGet(env, 'WINDIR', 'win32') || `${drive}\\Windows`
  const profile = envGet(env, 'USERPROFILE', 'win32') || home
  const fill: Record<string, string> = {}
  if (!has('ProgramData')) fill.ProgramData = envGet(env, 'ALLUSERSPROFILE', 'win32') || `${drive}\\ProgramData`
  if (!has('SystemRoot')) fill.SystemRoot = root
  if (!has('WINDIR')) fill.WINDIR = root
  if (!has('SystemDrive')) fill.SystemDrive = drive
  if (!has('ComSpec')) fill.ComSpec = `${root}\\System32\\cmd.exe`
  if (profile) {
    if (!has('USERPROFILE')) fill.USERPROFILE = profile
    const parsed = win32.parse(profile)
    if (!has('HOMEDRIVE') && parsed.root) fill.HOMEDRIVE = parsed.root.replace(/\\$/, '')
    if (!has('HOMEPATH') && parsed.root) fill.HOMEPATH = profile.slice(parsed.root.length - 1)
  }
  return fill
}

/** The environment for ssh: the worker's own, plus on Windows what ssh.exe needs and Orca leaves out. */
export function sshEnv(env: Env = process.env, platform = process.platform, home = homedir()): Env {
  if (platform !== 'win32') return { ...env }
  return { ...env, ...windowsFill(env, home) }
}

/** Which of the Windows ssh variables `env` has and which it lacks: names only. */
export function envReport(env: Env, platform = process.platform): string {
  const present = WINDOWS_SSH_VARS.filter((name) => envGet(env, name, platform))
  const missing = WINDOWS_SSH_VARS.filter((name) => !envGet(env, name, platform))
  return `has ${present.join(',') || '(none)'}; missing ${missing.join(',') || '(none)'}`
}

/** `ssh -V`: its exit status and first output line (the OpenSSH version, nothing personal). */
export function sshVersion(ssh: string, env: Env): Promise<string> {
  return new Promise((resolve) => {
    execFile(ssh, ['-V'], { env, timeout: 10_000, windowsHide: true, encoding: 'utf8' }, (error, stdout, stderr) => {
      const code = error ? (typeof error.code === 'number' ? error.code : String(error.code ?? 'failed')) : 0
      const line = `${String(stderr)}\n${String(stdout)}`.split(/\r?\n/).find((l) => l.trim()) ?? '(no output)'
      resolve(`exit ${code}: ${line.trim().slice(0, 120)}`)
    })
  })
}
