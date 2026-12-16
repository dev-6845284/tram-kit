// The vault split: TaskMem agents write to one vault while the panel shows another. Two rules,
// pure so the tests run them in Node:
// W2 (deterministic) - tm-route's `mode` sends new agents on this computer to the other vault.
// W1 (live) - agents Orca runs in the focused workspace have no TaskMem session in the shown vault.
// With tram.graph/1.1 a session node names the machine its agent runs on (`host`): W1 then says
// where the agents run and whether any live session in the shown vault comes from this computer.
// Live sessions from other machines are normal (their own route sent them here). Without host data
// (tram.graph/1, older hooks) the rules read as before. The other vault is never read here.
import type { AgentState, Split } from '../protocol'

/** How long an agent may run before a missing session node counts: the hook and the next export need a moment. */
export const SPLIT_GRACE_MS = 60_000

/**
 * Orca agent kinds whose TaskMem hooks write a session node with the client's session id: TaskMem
 * hooks Claude Code, the Antigravity CLI and OpenAI Codex (`tm hooks install --client codex`; Orca's
 * kind `codex`, whose session id is the Codex thread id the hooks send). Orca names the Antigravity
 * CLI (`agy`, whatever model it runs, Gemini included) `antigravity` and the Gemini CLI (`gemini`)
 * `gemini`, so the two stay apart. The Gemini CLI is left out: TaskMem has no hooks for it, so its
 * agents never have a session node and would only give false warnings.
 */
export const HOOKED_AGENTS: readonly string[] = ['claude', 'antigravity', 'codex']

/**
 * Kinds whose TaskMem hooks are opt-in, with the session node `client` that shows they are set up. Codex
 * hooks need `tm hooks install --client codex` and trust in Codex's `/hooks`; many users run Codex without
 * them. So a Codex agent counts only while the shown vault has a Codex session node (any, ended included):
 * without one there is nothing to say its agents should write here, and no false warning.
 */
export const OPT_IN_AGENTS: Readonly<Record<string, string>> = { codex: 'codex' }

/** The kinds W1 checks for this export: HOOKED_AGENTS minus opt-in kinds the vault shows no node of. */
export function hookedKinds(sessions: SplitSession[] | null): string[] {
  const clients = new Set((sessions ?? []).map((s) => s.client).filter((c) => typeof c === 'string'))
  return HOOKED_AGENTS.filter((k) => !(k in OPT_IN_AGENTS) || clients.has(OPT_IN_AGENTS[k]))
}

type Side = 'local' | 'remote'

/**
 * An Orca agent in the focused workspace: its kind (from `agents.list`), status and since when it
 * has been active. `sessionId` is Orca's provider session, the client's own id (for Claude Code the
 * `session_id` of its hooks, the one TaskMem's session node records); null until Orca has one.
 */
export type SplitAgent = { sessionId?: string | null; kind: string | null; state: AgentState; since: number }

/** What the worker knows of Orca's agents overall, for the W1 log line (counts only). */
export type SplitCounts = { agents: number; withSession: number; hooked: number; focused: number }

/** A session or sub node from the export: just what the split needs (`host` since tram.graph/1.1; `client`: the AI client, e.g. claude-code, codex). */
export type SplitSession = { session_id?: string; ended?: string; host?: string; client?: string }

export type SplitInput = {
  /** The vault the panel shows ('' while none). */
  shown: Side | ''
  /** tm-route's `mode`; null when route.json sets none. */
  routeMode: Side | null
  /** Where the focused workspace runs. */
  workspaceHost: Side | null
  /** The shown vault's session nodes, or null before the first export. */
  sessions: SplitSession[] | null
  agents: SplitAgent[]
  now: number
  /** This computer's host name (the worker's `os.hostname()`); absent or '' when unknown. */
  thisHost?: string | null
}

const vaultName = (side: Side) => (side === 'remote' ? "the SSH host's" : "this computer's")

/**
 * A host name's first DNS label in lower case ('' for none). Python's `socket.gethostname()`
 * (TaskMem) and Node's `os.hostname()` (this worker) may differ in case or in the domain part.
 */
export function hostLabel(name: string | null | undefined): string {
  return typeof name === 'string' ? (name.trim().split('.')[0] ?? '').toLowerCase() : ''
}

/** True when both names are known and name the same machine (first label, case-insensitive). */
export function sameHost(a: string | null | undefined, b: string | null | undefined): boolean {
  const label = hostLabel(a)
  return label !== '' && label === hostLabel(b)
}

/**
 * What the shown vault says about this computer: null when it cannot say (this host unknown, no
 * export yet, or no session node carries a host: tram.graph/1 or older hooks); else how many live
 * session nodes come from this computer.
 */
function hostView(input: SplitInput): { liveHere: number } | null {
  const sessions = input.sessions
  if (!hostLabel(input.thisHost) || !sessions || !sessions.some((s) => hostLabel(s.host))) return null
  return { liveHere: sessions.filter((s) => !s.ended && sameHost(s.host, input.thisHost)).length }
}

/** Active, hooked agents (hookedKinds), with or without a session id; W1 looks only at these. */
function candidates(agents: SplitAgent[], sessions: SplitSession[] | null): SplitAgent[] {
  const kinds = hookedKinds(sessions)
  return agents.filter((a) => a.state !== 'done' && a.kind !== null && kinds.includes(a.kind))
}

/** W1's arithmetic: how many agents write elsewhere, how many matched a live node, and the candidates. */
export type W1Count = { missing: number; matched: number; candidates: number; oldestMs: number | null }

/**
 * Agents past SPLIT_GRACE_MS count as missing when their session id has no live node in the shown
 * vault. Agents Orca gave no session id yet cannot be matched: only the host data speaks for them.
 */
export function w1Count(input: SplitInput): W1Count {
  const live = new Set((input.sessions ?? []).filter((s) => s.session_id && !s.ended).map((s) => s.session_id))
  const all = candidates(input.agents, input.sessions)
  const due = all.filter((a) => input.now - a.since >= SPLIT_GRACE_MS)
  const known = due.filter((a) => !!a.sessionId)
  const matched = known.filter((a) => live.has(a.sessionId as string)).length
  const missing = known.length - matched + unaccounted(input, due.length - known.length, matched)
  const oldestMs = all.length ? Math.max(...all.map((a) => input.now - a.since)) : null
  return { missing, matched, candidates: all.length, oldestMs }
}

/**
 * Agents on this computer without a session id: live sessions from this computer that no matched
 * agent holds may be theirs (or another tool's: then this errs towards no warning); the rest are
 * missing. Unknowable without host data (tram.graph/1) or for a workspace on another machine: none.
 */
function unaccounted(input: SplitInput, anonymous: number, matched: number): number {
  if (!anonymous || input.workspaceHost !== 'local') return 0
  const hosts = hostView(input)
  if (!hosts) return 0
  return Math.max(0, anonymous - Math.max(0, hosts.liveHere - matched))
}

/**
 * The W1 debug line (counts and booleans only, never an id or a path) and its key without the age,
 * so the controller logs it when what W1 sees changes.
 */
export function w1Line(input: SplitInput, counts: SplitCounts): { line: string; key: string } {
  const c = w1Count(input)
  const warn = !!input.shown && !!input.sessions && c.missing > 0
  const head = `split W1: agents ${counts.agents} (with session id ${counts.withSession}, hooked ${counts.hooked}, in focused workspace ${counts.focused}), candidates ${c.candidates}`
  const tail = `matched ${c.matched} -> warn ${warn ? 'yes' : 'no'}`
  const age = c.oldestMs === null ? 'none' : `${Math.round(c.oldestMs / 1000)}s`
  return { line: `${head}, oldest age ${age}, ${tail}`, key: `${head}|${c.oldestMs !== null && c.oldestMs >= SPLIT_GRACE_MS}|${tail}` }
}

/** W2: a workspace on this computer (or none known) whose route mode names the vault the panel does not show. */
function routeRule(input: SplitInput): string | null {
  const { shown, routeMode, workspaceHost } = input
  // Agents of a workspace on another machine run there: this computer's route does not apply to them.
  if (!shown || !routeMode || workspaceHost === 'remote' || routeMode === shown) return null
  return `New agents on this computer write to ${vaultName(routeMode)} vault (tm-route mode ${routeMode}); this panel shows ${vaultName(shown)} vault`
}

/** W1's subject: where the missing agents run when the shown vault carries host data, else "in this workspace". */
function liveSubject(n: number, workspaceHost: Side | null, known: boolean): string {
  const where = !known || workspaceHost === null ? null : workspaceHost === 'remote' ? 'the SSH host' : 'this computer'
  if (!where) return n === 1 ? '1 agent in this workspace has' : `${n} agents in this workspace have`
  return n === 1 ? `1 live agent on ${where} has` : `${n} live agents on ${where} have`
}

/** W1: agents active for SPLIT_GRACE_MS that no live session node in the shown vault accounts for (w1Count). */
function liveRule(input: SplitInput): string | null {
  if (!input.shown || !input.sessions) return null
  const n = w1Count(input).missing
  if (!n) return null
  const hosts = hostView(input)
  // Agents on this computer and not one live session from it in the shown vault: they all write elsewhere.
  const none = hosts && hosts.liveHere === 0 && input.workspaceHost === 'local' ? '; it has no live session from this computer' : ''
  return `${liveSubject(n, input.workspaceHost, !!hosts)} no TaskMem session in ${vaultName(input.shown)} vault, which this panel shows${none}: ${n === 1 ? 'it writes' : 'they write'} to another vault (tm-route mode or TASKMEM_ROUTE)`
}

/** The warning to show, or null. Both rules at once: one warning naming both. */
export function splitWarning(input: SplitInput): Split | null {
  const live = liveRule(input)
  const route = routeRule(input)
  if (live && route) return { level: 'warning', text: `${live}. ${route}` }
  if (live) return { level: 'warning', text: live }
  if (route) return { level: 'notice', text: route }
  return null
}

/** Milliseconds until the next agent's grace period ends (W1 may change then), or null when none is waiting. */
export function nextSplitCheck(agents: SplitAgent[], now: number, sessions: SplitSession[] | null = null): number | null {
  const waits = candidates(agents, sessions).map((a) => a.since + SPLIT_GRACE_MS - now).filter((ms) => ms > 0)
  return waits.length ? Math.min(...waits) : null
}
