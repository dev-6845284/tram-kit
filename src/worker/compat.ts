// Orca compatibility self-check (docs/orca-compat.md). Runs once when the worker starts: which
// parts of Orca's plugin API this Orca really offers, against what TRAM Kit uses. The result is
// logged (`orca plugin logs`) and served to the panel as `tram.compat`, so an Orca update that
// drops or renames something shows up as a named, degraded feature instead of a silent gap.
import type { CompatReport } from '../protocol'

/** Host API major TRAM Kit is written against (`pluginApi` in orca-plugin.json). */
export const HOST_MAJOR = 1

/** Host methods the worker calls; `since` is the host API minor that added it (orca-host typings). */
export const HOST_METHODS = [
  { method: 'agents.list', since: 2, capability: 'agent:read', feature: 'agent status in the graph' },
  { method: 'workspace.list', since: 3, capability: 'workspace:read', feature: 'focused project selection, Follow workspace vault choice and workspace names' },
  { method: 'project.list', since: 7, capability: 'workspace:read', feature: 'project names for selection sets' }
] as const

/** Worker API members TRAM Kit cannot run without: [path, what breaks]. */
export const WORKER_CORE: readonly (readonly [string, string])[] = [
  ['panels.handle', 'the panel cannot ask the worker anything'],
  ['panels.post', 'the panel gets no updates'],
  ['settings.get', 'settings cannot be read'],
  ['settings.set', 'settings cannot be changed from the panel'],
  ['settings.onDidChange', 'setting changes need a restart'],
  ['storage.get', 'imported themes cannot be read'],
  ['storage.set', 'imported themes cannot be saved'],
  ['events.on', 'no live workspace or agent events'],
  ['log', 'no plugin log lines']
]

/** The slice of the worker API the check reads; everything optional, since that is what it tests. */
export type CompatInput = {
  api?: { major?: unknown; minor?: unknown } | null
  host?: { has?: unknown } | null
  grantedCapabilities?: readonly string[] | null
  [key: string]: unknown
}

function memberIsFunction(root: unknown, path: string): boolean {
  let at: unknown = root
  for (const part of path.split('.')) {
    if (at === null || (typeof at !== 'object' && typeof at !== 'function')) return false
    at = (at as Record<string, unknown>)[part]
  }
  return typeof at === 'function'
}

/** What this Orca lacks, worst first. Pure: tests pass plain objects. */
export function checkCompat(orca: CompatInput): CompatReport {
  const major = typeof orca.api?.major === 'number' ? orca.api.major : null
  const minor = typeof orca.api?.minor === 'number' ? orca.api.minor : null
  const problems: string[] = []
  const missing: CompatReport['missing'] = []

  if (major !== null && major !== HOST_MAJOR) {
    problems.push(`Orca's plugin host API is ${major}.${minor ?? '?'}; TRAM Kit is written for ${HOST_MAJOR}.x`)
  }
  const core = WORKER_CORE.filter(([path]) => !memberIsFunction(orca, path))
  for (const [path, effect] of core) problems.push(`orca.${path} is missing: ${effect}`)

  const has = typeof orca.host?.has === 'function' ? (orca.host.has as (m: string) => boolean).bind(orca.host) : null
  const granted = orca.grantedCapabilities ?? []
  for (const need of HOST_METHODS) {
    if (!granted.includes(need.capability)) continue  // not consented: the feature is off by choice, not by Orca
    const offered = has ? has(need.method) : minor === null || minor >= need.since
    if (!offered) missing.push({ method: need.method, feature: need.feature })
  }
  return {
    ok: problems.length === 0 && missing.length === 0,
    fatal: core.length > 0 || (major !== null && major !== HOST_MAJOR),
    host: major === null ? null : { major, minor: minor ?? 0 },
    problems,
    missing
  }
}

/** One log line: `compat ok (host API 1.10)` or what is missing. */
export function describeCompat(report: CompatReport): string {
  const host = report.host ? `host API ${report.host.major}.${report.host.minor}` : 'host API unknown'
  if (report.ok) return `compat ok (${host})`
  const parts = [...report.problems, ...report.missing.map((m) => `${m.method} not offered: no ${m.feature}`)]
  return `compat ${report.fatal ? 'BROKEN' : 'degraded'} (${host}): ${parts.join('; ')}`
}
