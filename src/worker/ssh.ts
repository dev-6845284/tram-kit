// Reads TaskMem on another machine over SSH, for an Orca that runs where the vault is not (a
// Windows desktop paired with the Linux machine that holds the vault). Read-only: `tm export
// graph`, `tm task brief` (Copy brief), `head -c` of one note, and a `find` that tells when anything changed. ssh's remote
// command is always `sh -s`, which every login shell (sh, bash, zsh, fish, csh) parses the same
// way; the POSIX script itself goes to that `sh` on stdin, so the login shell never sees it. Every
// argument in the script is single-quoted, and note paths must stay inside the vault's real path.
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { posix } from 'node:path'
import { checkDoc, type GraphDoc } from '../contract'
import { sshHostOk } from './guard'
import { briefArgs, BRIEF_TIMEOUT_MS } from './brief'
import { explainFailure, exportArgs } from './exporter'
import { BODY_CAP, FRONT_CAP, splitFrontmatter, type NoteText } from './notes'
import { envReport, sshEnv, sshVersion } from './ssh-env'

/** How often the worker asks the remote vault whether anything changed. */
export const POLL_MS = 15_000
const FILE_CAP = 2 * 1024 * 1024

/** What ssh asks the remote login shell to run: a POSIX `sh` that reads its script from stdin. */
export const REMOTE_SHELL = 'sh -s'

export type Remote = { host: string; tm: string; vault: string }

/** A POSIX shell word for `value`; a leading `~/` stays expandable. */
export function shellQuote(value: string): string {
  const quote = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`
  if (value === '~') return '"$HOME"'
  if (value.startsWith('~/')) return `"$HOME"/${quote(value.slice(2))}`
  return quote(value)
}

/** `rel` joined to the remote vault, or null when it would leave it or is not a note. */
export function remoteNotePath(vault: string, rel: string): string | null {
  const clean = posix.normalize(rel.replace(/\\/g, '/'))
  if (!clean.endsWith('.md') || clean.startsWith('/') || clean === '..' || clean.startsWith('../')) return null
  return posix.join(vault, clean)
}

/** Windows ships OpenSSH in System32; Orca's worker PATH may not list it. */
export function findSsh(platform = process.platform, env = process.env): string {
  if (platform === 'win32') {
    const builtIn = `${env.SystemRoot ?? 'C:\\Windows'}\\System32\\OpenSSH\\ssh.exe`
    if (existsSync(builtIn)) return builtIn
  }
  return 'ssh'
}

/**
 * The ssh arguments that start `sh -s` on `host` without ever prompting. `StrictHostKeyChecking=yes`
 * connects only to a host whose key is already in known_hosts, whatever ~/.ssh/config says.
 */
export function sshArgs(host: string, verbose = false): string[] {
  if (!sshHostOk(host)) throw new Error(`not a plain SSH host name or alias: ${JSON.stringify(host)}`)
  return ['-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'ConnectTimeout=10', '-o', 'ServerAliveInterval=15', '-T',
    ...(verbose ? ['-v'] : []), '--', host, REMOTE_SHELL]
}

export function exportCommand(remote: Remote, realms: string[], archived: boolean): string {
  return `TASKMEM_VAULT=${shellQuote(remote.vault)} ${shellQuote(remote.tm)} ${exportArgs(realms, archived).map(shellQuote).join(' ')} </dev/null`
}

/** `tm task brief <id>` on the remote vault (Copy brief). */
export function briefCommand(remote: Remote, taskId: string): string {
  return `TASKMEM_VAULT=${shellQuote(remote.vault)} ${shellQuote(remote.tm)} ${briefArgs(taskId).map(shellQuote).join(' ')} </dev/null`
}

/** One line that changes whenever a note under TaskMem/ or Projects/ is added, removed or edited. */
export function fingerprintCommand(vault: string): string {
  const dirs = ['TaskMem', 'Projects'].map((d) => shellQuote(posix.join(vault, d))).join(' ')
  return `find ${dirs} -name '.*' -prune -o -printf '%T@ %s\\n' </dev/null | awk '{n++; s+=$2; if ($1>m) m=$1} END {print m, n, s}'`
}

/**
 * Prints the first FILE_CAP bytes of the note at `path`, only when its real path (symlinks
 * resolved) is inside the vault's real path; otherwise fails with exit 3.
 */
export function noteCommand(vault: string, path: string): string {
  return `v=$(realpath ${shellQuote(vault)}) && p=$(realpath ${shellQuote(path)}) && case "$p" in "$v"/*) exec head -c ${FILE_CAP} "$p" </dev/null ;; ` +
    `*) echo 'not a note inside the vault' >&2; exit 3 ;; esac`
}

/** Why an ssh run failed, in one line: stderr's last line (or that it was empty) and the exit status. */
export function sshFailure(error: { code?: unknown; signal?: unknown; killed?: boolean }, stderr: string): string {
  const text = stderr.trim() ? explainFailure(stderr, '') : 'no message on stderr'
  const status = error.killed ? 'timed out' : typeof error.code === 'number' ? `exit ${error.code}`
    : error.signal ? `signal ${String(error.signal)}` : String(error.code ?? 'failed')
  return `${text} (${status})`
}

type RunOptions = { signal?: AbortSignal; timeout?: number; maxBuffer?: number; verbose?: boolean }

/** The execFile options every ssh run uses (no shell: the remote command stays one argument). */
export function spawnOptions(options: RunOptions = {}, env = sshEnv()) {
  return {
    env, maxBuffer: options.maxBuffer ?? 256 * 1024 * 1024, timeout: options.timeout ?? 120_000,
    signal: options.signal, windowsHide: true, encoding: 'utf8' as const
  }
}

/** Runs `script` on `host` (sent to `sh -s` on stdin). Rejects with an Error whose `stderr` holds ssh's whole stderr. */
function run(host: string, script: string, options: RunOptions = {}): Promise<string> {
  let args: string[]
  try {
    args = sshArgs(host, options.verbose)
  } catch (error) {
    return Promise.reject(error)
  }
  return new Promise((resolve, reject) => {
    const child = execFile(findSsh(), args, spawnOptions(options), (error, stdout, stderr) => {
      if (error) reject(Object.assign(new Error(sshFailure(error, String(stderr))), { stderr: String(stderr) }))
      else resolve(String(stdout))
    })
    child.stdin?.on('error', () => {})  // ssh exited before reading it: its exit status says why
    child.stdin?.end(`${script}\n`)
  })
}

export async function runRemoteExport(remote: Remote, realms: string[], archived: boolean, signal?: AbortSignal): Promise<GraphDoc> {
  const stdout = await run(remote.host, exportCommand(remote, realms, archived), { signal })
  try {
    return checkDoc(JSON.parse(stdout))
  } catch (cause) {
    throw new Error(`tm export graph over ssh: ${(cause as Error).message}`)
  }
}

export async function readRemoteNote(remote: Remote, rel: string): Promise<NoteText> {
  const path = remoteNotePath(remote.vault, rel)
  if (!path) throw new Error('not a note inside the vault')
  const text = await run(remote.host, noteCommand(remote.vault, path), { timeout: 30_000, maxBuffer: FILE_CAP + 1024 })
  const { front, body } = splitFrontmatter(text)
  const truncated = body.length > BODY_CAP || front.length > FRONT_CAP || text.length >= FILE_CAP
  return { body: body.slice(0, BODY_CAP), front: front.slice(0, FRONT_CAP), truncated }
}

export async function readRemoteBrief(remote: Remote, taskId: string): Promise<string> {
  try {
    return await run(remote.host, briefCommand(remote, taskId), { timeout: BRIEF_TIMEOUT_MS, maxBuffer: 4 * 1024 * 1024 })
  } catch (error) {
    throw new Error(`tm task brief over ssh: ${(error as Error).message}`)
  }
}

/** How ssh is started, for the log: names of the Windows variables it gets, options, argv size, `ssh -V`. */
async function describeSpawn(remote: Remote): Promise<string> {
  const ssh = findSsh()
  const { env, timeout, windowsHide } = spawnOptions({ timeout: 30_000 })
  const argc = sshArgs(remote.host).length
  const shown = ssh === 'ssh' ? 'ssh from PATH' : ssh // the System32 path: nothing personal
  return `${shown} (${process.platform}); worker env ${envReport(process.env)}; ssh env ${envReport(env)}; ` +
    `execFile no shell, windowsHide=${windowsHide}, timeout=${timeout}, stdio piped, ${argc} args, script on stdin; ` +
    `ssh -V with ssh env ${await sshVersion(ssh, env)}, with worker env ${await sshVersion(ssh, process.env)}`
}

/** After a failure: how ssh is started, then the same poll once with `ssh -v`, logging the last debug lines. */
async function diagnose(remote: Remote, log: (message: string) => void): Promise<void> {
  log(`ssh spawn: ${await describeSpawn(remote)}`)
  try {
    await run(remote.host, fingerprintCommand(remote.vault), { timeout: 30_000, verbose: true })
    log(`ssh poll ${remote.host}: works again (with -v)`)
  } catch (error) {
    const tail = String((error as { stderr?: string }).stderr ?? '').trim().split(/\r?\n/).slice(-8).join(' | ')
    log(`ssh -v ${remote.host}: ${(error as Error).message}; last lines: ${tail || '(none)'}`)
  }
}

/** Polls the remote vault; calls `onChange` when its fingerprint moves. Returns a stop function. */
export function pollRemote(remote: Remote, onChange: () => void, log: (message: string) => void, every = POLL_MS): () => void {
  let last = ''
  let busy = false
  let failed = false
  const tick = async () => {
    if (busy) return
    busy = true
    try {
      const now = (await run(remote.host, fingerprintCommand(remote.vault), { timeout: 30_000 })).trim()
      if (last && now !== last) onChange()
      last = now
      failed = false
    } catch (error) {
      if (!failed) {
        log(`ssh poll ${remote.host}: ${(error as Error).message}`)
        await diagnose(remote, log) // inside `busy`: no poll runs beside the -v run
      }
      failed = true
    } finally {
      busy = false
    }
  }
  void tick()
  const timer = setInterval(() => void tick(), every)
  return () => clearInterval(timer)
}
