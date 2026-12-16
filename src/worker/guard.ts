// Checks on the settings that decide which program the worker runs and where ssh connects.
// Orca gives the panel the plugin's settings too (`settings:own` is shared by every surface), so a
// panel can write them without `tram.config`. The worker therefore checks these values each time it
// reads them, whoever wrote them: Orca's Settings, the setup form, or tm-route's route.json.
import { posix, win32 } from 'node:path'

/** File names the TaskMem command may have (`.exe`/`.com` on Windows). */
export const TM_NAMES = ['tm', 'taskmem']

const CONTROL = /[\u0000-\u001f\u007f]/

/** Whether `path` names the TaskMem command: its file name is `tm` or `taskmem`. */
export function tmNameOk(path: string, platform = process.platform): boolean {
  if (platform !== 'win32') return TM_NAMES.includes(posix.basename(path))
  return TM_NAMES.includes(win32.basename(path).toLowerCase().replace(/\.(exe|com)$/, ''))
}

/**
 * A plain SSH destination: a host name, IP address or ~/.ssh/config alias, optionally `user@`
 * before it. No spaces, no leading `-` (an ssh option), no `:`/`/` (a port or path), no quotes.
 */
export function sshHostOk(host: string): boolean {
  return host.length <= 255 && /^(?:[A-Za-z0-9_][A-Za-z0-9._-]*@)?[A-Za-z0-9_][A-Za-z0-9._-]*$/.test(host)
}

/** The TaskMem command on the SSH host: `tm`/`taskmem` from its PATH, or an absolute or `~/` path to one. */
export function remoteTmOk(path: string): boolean {
  if (CONTROL.test(path)) return false
  const placed = path.startsWith('/') || path.startsWith('~/') || !path.includes('/')
  return placed && TM_NAMES.includes(posix.basename(path))
}

/** The vault folder on the SSH host: an absolute or `~/` path. */
export function remoteVaultOk(path: string): boolean {
  return !CONTROL.test(path) && (path.startsWith('/') || path === '~' || path.startsWith('~/'))
}

/** Why the remote settings cannot be used, one line each (empty when they can). */
export function remoteProblems(host: string, tm: string, vault: string): string[] {
  const problems: string[] = []
  if (host && !sshHostOk(host)) problems.push(`not a plain SSH host name or alias: ${JSON.stringify(host)}`)
  if (tm && !remoteTmOk(tm)) problems.push('the TaskMem command on the SSH host must be named tm or taskmem (a name on its PATH, or an absolute or ~/ path)')
  if (vault && !remoteVaultOk(vault)) problems.push('the vault folder on the SSH host must be an absolute or ~/ path')
  return problems
}
