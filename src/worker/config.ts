// Where the worker finds `tm` and the vault: the plugin's settings first, then tm-route's
// ~/.taskmem/route.json (TaskMem's router for a second machine), then common places.
// The worker's environment is filtered (no TASKMEM_VAULT, no shell-rc PATH changes), so nothing
// here may rely on the variables the person's shell sets.
import { accessSync, constants, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, isAbsolute, join } from 'node:path'
import type { Config, SourceMode } from '../protocol'
import { tmNameOk } from './guard'

export const DEFAULT_CONFIG: Config = {
  source: 'auto', tmPath: '', vault: '', realms: '', sshHost: '', remoteTmPath: '', remoteVault: ''
}

type SettingsReader = { get(): Promise<Record<string, unknown>> }

const MODES: SourceMode[] = ['auto', 'local', 'remote']

export async function readConfig(settings: SettingsReader): Promise<Config> {
  const raw = await settings.get()
  const text = (key: keyof Config) => (typeof raw[key] === 'string' ? (raw[key] as string).trim() : '')
  const source = text('source') as SourceMode
  return {
    source: MODES.includes(source) ? source : 'auto',
    tmPath: text('tmPath'), vault: text('vault'), realms: text('realms'),
    sshHost: text('sshHost'), remoteTmPath: text('remoteTmPath'), remoteVault: text('remoteVault')
  }
}

/** tm-route's config; `mode` is the vault agents on this computer use (`local` or `remote`). */
export type Route = { mode?: 'local' | 'remote'; local: { vault?: string }; remote: { host?: string; tm?: string; vault?: string } }

/** tm-route's config (`~/.taskmem/route.json`), or empty parts when there is none; an unknown `mode` is left out. */
export function readRoute(home = homedir()): Route {
  try {
    const raw = JSON.parse(readFileSync(join(home, '.taskmem', 'route.json'), 'utf8')) as Partial<Route>
    const route: Route = { local: raw.local ?? {}, remote: raw.remote ?? {} }
    if (raw.mode === 'local' || raw.mode === 'remote') route.mode = raw.mode
    return route
  } catch {
    return { local: {}, remote: {} }
  }
}

/** The settings with blanks filled from tm-route's config. */
export function withRoute(config: Config, route: Route = readRoute()): Config {
  return {
    ...config,
    vault: config.vault || route.local.vault || '',
    sshHost: config.sshHost || route.remote.host || '',
    remoteTmPath: config.remoteTmPath || route.remote.tm || '',
    remoteVault: config.remoteVault || route.remote.vault || ''
  }
}

export function expandHome(path: string): string {
  if (path === '~') return homedir()
  return path.startsWith('~/') ? join(homedir(), path.slice(2)) : path
}

/**
 * Whether the worker can start `path` itself (execFile, no shell). Windows does not check X_OK and
 * starts only .exe and .com files that way (a script fails with EFTYPE, a .cmd or .bat with
 * EINVAL), so anything else there counts as no executable instead of failing at the export.
 * A file anyone may write (mode o+w) is refused on POSIX: another account could replace it.
 */
function isExecutable(path: string, platform: string): boolean {
  if (platform === 'win32' && !/\.(exe|com)$/i.test(path)) return false
  try {
    const info = statSync(path)
    if (!info.isFile() || (platform !== 'win32' && (info.mode & 0o002) !== 0)) return false
    accessSync(path, constants.X_OK)
    return true
  } catch {
    return false
  }
}

function isVault(path: string): boolean {
  try {
    return statSync(join(path, 'TaskMem')).isDirectory()
  } catch {
    return false
  }
}

/**
 * The `tm` to run: the setting when it is an absolute path to an executable named `tm` or `taskmem`
 * (guard.ts), else the first `tm` on PATH, in ~/.local/bin or in tm-route's venv
 * (`~/.taskmem/venv`; `Scripts\tm.exe` on Windows).
 */
export function findTm(setting: string, envPath = process.env.PATH ?? '', platform = process.platform): string {
  if (setting) {
    const path = expandHome(setting)
    return isAbsolute(path) && tmNameOk(path, platform) && isExecutable(path, platform) ? path : ''
  }
  const names = platform === 'win32' ? ['tm.exe'] : ['tm']
  const venv = join(homedir(), '.taskmem', 'venv', platform === 'win32' ? 'Scripts' : 'bin')
  const dirs = [...envPath.split(delimiter).filter(Boolean), join(homedir(), '.local', 'bin'), venv]
  for (const dir of dirs) {
    for (const name of names) {
      const candidate = join(dir, name)
      if (isExecutable(candidate, platform)) return candidate
    }
  }
  return ''
}

/** The vault: the setting when it holds a TaskMem/ folder, else the first common place that does. */
export function findVault(setting: string): string {
  if (setting) {
    const path = expandHome(setting)
    return isAbsolute(path) && isVault(path) ? path : ''
  }
  const home = homedir()
  const candidates = ['TaskMem Vault', 'Documents/Obsidian Vault', 'Obsidian Vault', 'Documents/vault', 'vault', 'Vault']
  for (const rel of candidates) {
    const path = join(home, rel)
    if (isVault(path)) return path
  }
  return ''
}

export function realmList(realms: string): string[] {
  return realms
    .split(',')
    .map((r) => r.trim())
    .filter(Boolean)
}
