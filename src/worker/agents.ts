// Agent setup for the Health tab's Setup section (panel/tram/setup*.js): which AI clients on the producing host
// have TaskMem's MCP server, hooks, skill, tool-lease hook and (Codex) hook trust. Read only from the export's
// `producer.agents` (tram.graph/1.4); TRAM never reads agent configs itself. Everything is checked against
// closed shapes here, so no path, command or other free text from the export reaches the panel.
import type { AgentCheck, GraphDoc } from '../contract'

export type SetupCheck = { id: string; status: 'ok' | 'missing' | 'outdated' | 'unknown' | 'n/a'; detail?: string; fix?: string }
export type SetupAgent = { client: 'claude-code' | 'codex' | 'antigravity'; detected: string[]; last_seen: string | null; checks: SetupCheck[] }

/** What the panel gets: the producing host's OS (picks the fix command shape), whether tm-route is set up on
 * this computer, the host to name when the export came over SSH (else ''), `failed` when TaskMem's check failed. */
export type AgentsView = { os: 'linux' | 'darwin' | 'windows' | null; route: boolean; host: string; failed: boolean; list: SetupAgent[] }

const CLIENTS = ['claude-code', 'codex', 'antigravity'] as const
const STATUSES = ['ok', 'missing', 'outdated', 'unknown', 'n/a'] as const
const OSES = ['linux', 'darwin', 'windows'] as const
/** Check ids, details and detection reasons are lower-case words; fix ids `client.check`. Anything else is dropped. */
const WORD = /^[a-z][a-z_]{0,31}$/
const FIX = /^[a-z]+\.[a-z_]{1,31}$/
const HOST = /^[A-Za-z0-9][A-Za-z0-9.-]{0,62}$/

const isOne = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === 'string' && (list as readonly string[]).includes(v)

function check(raw: AgentCheck | null | undefined): SetupCheck | null {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !WORD.test(raw.id) || !isOne(STATUSES, raw.status)) return null
  const out: SetupCheck = { id: raw.id, status: raw.status }
  if (typeof raw.detail === 'string' && WORD.test(raw.detail)) out.detail = raw.detail
  if ((raw.status === 'missing' || raw.status === 'outdated') && typeof raw.fix === 'string' && FIX.test(raw.fix)) out.fix = raw.fix
  return out
}

function agent(raw: unknown): SetupAgent | null {
  const a = raw as { client?: unknown; detected?: unknown; last_seen?: unknown; checks?: unknown } | null
  if (!a || typeof a !== 'object' || !isOne(CLIENTS, a.client)) return null
  const detected = Array.isArray(a.detected) ? a.detected.filter((d): d is string => typeof d === 'string' && WORD.test(d)) : []
  if (!detected.length) return null
  const seen = typeof a.last_seen === 'string' && !Number.isNaN(Date.parse(a.last_seen)) ? new Date(a.last_seen).toISOString() : null
  const checks = (Array.isArray(a.checks) ? a.checks : []).map(check).filter((c): c is SetupCheck => c !== null)
  return { client: a.client, detected, last_seen: seen, checks }
}

/**
 * The Setup section's data, or undefined when the export has no `producer.agents` (TaskMem before
 * tram.graph/1.4): the section then stays hidden. `remote`: the export came over SSH, so the section names
 * the host the checks ran on. `route`: tm-route is set up on this computer (route.json has a mode).
 */
export function agentsState(doc: GraphDoc, { remote = false, route = false } = {}): AgentsView | undefined {
  const p = doc.producer
  if (!p || !('agents' in p) || p.agents === undefined) return undefined
  const os = isOne(OSES, p.os) ? p.os : null
  const host = remote && typeof p.host === 'string' && HOST.test(p.host) ? p.host : ''
  if (!Array.isArray(p.agents)) return { os, route, host, failed: true, list: [] }
  const list = p.agents.map(agent).filter((a): a is SetupAgent => a !== null)
  const seen = new Set<string>()
  return { os, route, host, failed: false, list: list.filter((a) => !seen.has(a.client) && Boolean(seen.add(a.client))) }
}
