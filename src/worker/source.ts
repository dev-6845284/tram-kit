// Where the graph comes from: TaskMem on this machine, or on another one over SSH. Both read the
// same `tm export graph` and the same note files; they differ in how they run and notice changes.
import type { Config } from '../protocol'
import type { GraphDoc } from '../contract'
import { expandHome, findTm, findVault } from './config'
import { remoteProblems, tmNameOk } from './guard'
import { runExport, type ExportOptions } from './exporter'
import { runBrief } from './brief'
import { readNote, type NoteText } from './notes'
import { pollRemote, readRemoteBrief, readRemoteNote, runRemoteExport, type Remote } from './ssh'
import { watchVault } from './watch'

export type Source = {
  /** Changes when the source does, so the controller restarts watching. */
  key: string
  tmPath: string
  vault: string
  sshHost: string
  export(realms: string[], archived: boolean): Promise<GraphDoc>
  readNote(rel: string): Promise<NoteText>
  /** TaskMem's hand-off brief for one task (`tm task brief <id>`, read-only). */
  brief(taskId: string): Promise<string>
  watch(onChange: () => void, log: (message: string) => void): () => void
}

export type Exporter = (options: ExportOptions) => Promise<GraphDoc>

function local(tmPath: string, vault: string, exporter: Exporter): Source {
  return {
    key: `local\n${tmPath}\n${vault}`, tmPath, vault, sshHost: '',
    export: (realms, archived) => exporter({ tm: tmPath, vault, realms, archived }),
    readNote: (rel) => readNote(vault, rel),
    brief: (taskId) => runBrief(tmPath, vault, taskId),
    watch: (onChange, log) => watchVault(vault, onChange, log)
  }
}

function remote(r: Remote): Source {
  return {
    key: `ssh\n${r.host}\n${r.tm}\n${r.vault}`, tmPath: r.tm, vault: r.vault, sshHost: r.host,
    export: (realms, archived) => runRemoteExport(r, realms, archived),
    readNote: (rel) => readRemoteNote(r, rel),
    brief: (taskId) => readRemoteBrief(r, taskId),
    watch: (onChange, log) => pollRemote(r, onChange, log)
  }
}

/** Not set up: what is missing, and the paths found on `side` (the side the setup form fills in). */
type Found = { source: Source } | { missing: string[]; tmPath: string; vault: string; side: 'local' | 'remote' }

function tmMissing(setting: string): string {
  if (!setting) return '`tm` not found'
  return tmNameOk(expandHome(setting)) ? `no executable at ${setting}` : `the TaskMem command must be a file named tm or taskmem: ${setting}`
}

function resolveLocal(config: Config, exporter: Exporter): Found {
  const tmPath = findTm(config.tmPath)
  const vault = findVault(config.vault)
  if (tmPath && vault) return { source: local(tmPath, vault, exporter) }
  const missing = [!tmPath && tmMissing(config.tmPath),
    !vault && (config.vault ? `no TaskMem/ folder in ${config.vault}` : 'vault not found')].filter(Boolean) as string[]
  return { missing, tmPath, vault, side: 'local' }
}

/** Shown when the header's SSH button is on but no SSH host is set. */
export const NO_SSH_HOST = 'The header\'s SSH button reads a vault on another machine over SSH (separate from Orca\'s own ' +
  'remote connection), and no SSH host is set. Set one below, or press the monitor button (This computer) to read the vault here.'

function resolveRemote(config: Config): Found {
  const host = config.sshHost
  const missing = [!host && NO_SSH_HOST, host && !config.remoteTmPath && `set the TaskMem command on ${host}`,
    host && !config.remoteVault && `set the vault folder on ${host}`, ...remoteProblems(host, config.remoteTmPath, config.remoteVault)
  ].filter(Boolean) as string[]
  if (missing.length) return { missing, tmPath: config.remoteTmPath, vault: config.remoteVault, side: 'remote' }
  return { source: remote({ host, tm: config.remoteTmPath, vault: config.remoteVault.replace(/\/+$/, '') }) }
}

/** Which side `auto` wants: a workspace on another host takes the SSH host; one on this computer, or none known, tm-route's mode. */
export function autoSide(host: 'local' | 'remote' | null, routeMode: 'local' | 'remote' = 'local'): 'local' | 'remote' {
  return host === 'remote' ? 'remote' : routeMode
}

/**
 * The source the settings choose: `local` or `remote`, or with `auto` the side `autoSide` picks
 * (falling back to the other when that one is not set up). When neither is, auto reports the SSH
 * side's problems only if an SSH host is set: without one, SSH was never set up and this computer's are the useful ones.
 */
export function resolveSource(
  config: Config, host: 'local' | 'remote' | null = null, exporter: Exporter = runExport, routeMode: 'local' | 'remote' = 'local'
): Found {
  const wantRemote = config.source === 'remote' || (config.source === 'auto' && autoSide(host, routeMode) === 'remote')
  const first = wantRemote ? resolveRemote(config) : resolveLocal(config, exporter)
  if ('source' in first || config.source !== 'auto') return first
  const other = wantRemote ? resolveLocal(config, exporter) : resolveRemote(config)
  return 'source' in other || (wantRemote && !config.sshHost) ? other : first
}
