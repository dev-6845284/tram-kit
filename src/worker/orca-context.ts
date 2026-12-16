// What Orca knows that TaskMem does not: the project of the focused workspace (to apply the
// selection set linked to it) and each agent's live status (to show waiting/blocked agents).
// Both need a capability (`workspace:read`, `agent:read`); without it the panel just gets nulls.
import type { AgentState, OrcaContextView, OrcaProject } from '../protocol'
import { HOOKED_AGENTS, type SplitAgent, type SplitCounts } from './split'
import { scanAgents, workspaceNames } from './orca-links'

type WorkspaceContext = { workspaceId?: string; branch: string; displayName: string } | null
type WorkspaceRow = { id: string; name: string; project?: string | null; projectId?: string | null; branch: string | null; hostId?: string | null }
type WorkspaceList = { workspaces: WorkspaceRow[]; truncated?: boolean }
type Host = 'local' | 'remote' | null
/** An `agents.list` row; `sessionId` (the client's own session id) is null until Orca has one, e.g. before an agent's first hook. */
type AgentRow = { state: AgentState; sessionId?: string | null; stateStartedAt?: number; agent?: string | null; terminalId?: string | null }
/**
 * An `agent.status.changed` payload: no agent kind; `sessionId` optional; `workspaceListId` is the
 * id `workspace.list` and `workspace.readContext` give, `workspaceId` Orca's raw worktree id.
 */
type AgentEvent = Omit<AgentRow, 'agent'> & {
  receivedAt: number; workspaceListId?: string; workspaceId?: string | null; paneKey?: string; terminalId?: string
}
/** What the worker keeps per agent session: Orca's status, the agent kind (only `agents.list` names it), its workspace and since when it is active. */
type AgentInfo = { state: AgentState; at: number; kind: string | null; workspace: string | null; since: number }
/** How Orca names an agent: its session id when it has one, its terminal (both payloads) or pane (events only). */
type AgentIds = { sessionId?: string | null; terminal?: string | null; pane?: string | null }

/** The slice of the worker API this module uses (a stand-in in tests). */
export type ContextHost = {
  granted: readonly string[]
  /** Whether this Orca offers a host method (`orca.host.has`); missing means yes, as in tests. */
  has?(method: string): boolean
  call(method: string, params?: unknown): Promise<unknown>
  /** Host API minor (`orca.api.minor`), for calls whose params grew. */
  minor?: number
  on(event: 'workspace.changed' | 'agent.status.changed', handler: (payload: never) => void): { dispose(): void }
  post(view: OrcaContextView): void
  log(message: string): void
}

/** Agents Orca has not heard from for this long drop out of the map. */
export const AGENT_TTL_MS = 12 * 60 * 60 * 1000

/** Shortest gap between two `agents.list` calls made to learn the kind of an agent seen only in a status event. */
export const AGENT_RELIST_MS = 10_000

/** Relists in a row while an active agent in the focused workspace still has no kind. */
export const AGENT_RELIST_TRIES = 3

/** Keys of an agent Orca gave no session id: by terminal (shared by events and `agents.list`), else by pane. */
export function anonymousKeys(ids: AgentIds): string[] {
  return [ids.terminal ? `t:${ids.terminal}` : '', ids.pane ? `p:${ids.pane}` : ''].filter(Boolean)
}

/** The agent record after a status: `since` restarts when an agent becomes active after `done` (or is new). */
export function nextAgent(
  prev: AgentInfo | undefined, state: AgentState, at: number, kind: string | null, workspace: string | null, startedAt = at
): AgentInfo {
  const stillActive = prev && prev.state !== 'done' && state !== 'done'
  return { state, at, kind: kind ?? prev?.kind ?? null, workspace: workspace ?? prev?.workspace ?? null, since: stillActive ? prev.since : startedAt }
}

/** The focused workspace's row (if listed), where it runs, and whether its id was in the list. */
export type WorkspaceMatch = { row: WorkspaceRow | null; host: 'local' | 'remote' | null; found: boolean }

/**
 * Finds the focused workspace in `workspace.list`. A context with an id matches by id only: an id
 * the list lacks is a workspace on another host (Orca may list only this computer's rows), or
 * unknown when the list was cut short. Only a context without an id falls back to name and branch.
 */
export function matchWorkspace(context: WorkspaceContext, rows: WorkspaceRow[], truncated = false): WorkspaceMatch {
  if (!context) return { row: null, host: null, found: false }
  if (context.workspaceId) {
    const row = rows.find((r) => r.id === context.workspaceId) ?? null
    if (row) return { row, host: hostKind(row.hostId), found: true }
    return { row: null, host: truncated ? null : 'remote', found: false }
  }
  const row = rows.find((r) => r.name === context.displayName && (r.branch ?? '') === (context.branch ?? '')) ?? null
  return { row, host: row ? hostKind(row.hostId) : null, found: false }
}

/** A host id for the log: `local`, `runtime:<id>`, `none`; an `ssh:` target is a host name, so only `ssh:…`. */
export function hostLabel(hostId: string | null | undefined): string {
  if (!hostId) return 'none'
  return hostId.startsWith('ssh:') ? 'ssh:…' : hostId
}

/** `local` (or none recorded) is this computer; `ssh:…` and `runtime:…` are other hosts. */
export function hostKind(hostId: string | null | undefined): 'local' | 'remote' {
  return !hostId || hostId === 'local' ? 'local' : 'remote'
}

export class OrcaContext {
  project: OrcaProject | null = null
  /** Where the focused workspace runs. */
  host_: Host = null
  projects: OrcaProject[] = []
  readonly agents = new Map<string, AgentInfo>()
  /** Agents Orca has not given a session id yet, by anonymousKeys; moved to `agents` once it has. */
  readonly anonymous = new Map<string, AgentInfo>()
  private relistTries = 0
  /** Workspace id -> name, from every `workspace.list` answer (the panel's "Workspace: <name>"). */
  readonly names = new Map<string, string>()
  /** The focused workspace's id (as `workspace.list` gives it), null when none or unknown. */
  focusId: string | null = null
  private relistTimer: ReturnType<typeof setTimeout> | null = null
  private lastList = 0
  private lastAgentError = ''
  private disposers: { dispose(): void }[] = []
  private postTimer: ReturnType<typeof setTimeout> | null = null
  private lastLog = ''
  /** Counts focus lookups, so an older answer never overwrites a newer one. */
  private focusSeq = 0
  private settleFirst: (host: Host) => void = () => {}
  /** Resolves with the focused workspace's host once the first lookup is done (or at once without `workspace:read`). */
  readonly firstFocus: Promise<Host> = new Promise((resolve) => { this.settleFirst = resolve })

  constructor(private readonly host: ContextHost) {}

  get canWorkspace(): boolean {
    return this.host.granted.includes('workspace:read') && this.offers('workspace.list')
  }

  get canAgents(): boolean {
    return this.host.granted.includes('agent:read') && this.offers('agents.list')
  }

  /** Feature detection: an Orca that dropped a method turns the feature off instead of failing. */
  private offers(method: string): boolean {
    return this.host.has ? this.host.has(method) : true
  }

  view(): OrcaContextView {
    const now = Date.now()
    const agents: Record<string, AgentState> = {}
    for (const [id, a] of this.agents) if (now - a.at < AGENT_TTL_MS) agents[id] = a.state
    const workspaces = workspaceNames(this.agents, this.names, AGENT_TTL_MS, now)
    return {
      project: this.project, projects: this.projects, agents, workspace: this.canWorkspace, agentStatus: this.canAgents, host: this.host_,
      workspaces
    }
  }

  /** Every agent Orca told us about within AGENT_TTL_MS, with its session id or null. */
  private known(now: number): [string | null, AgentInfo][] {
    const out: [string | null, AgentInfo][] = []
    for (const [id, a] of this.agents) if (now - a.at < AGENT_TTL_MS) out.push([id, a])
    for (const a of this.anonymous.values()) if (now - a.at < AGENT_TTL_MS) out.push([null, a])
    return out
  }

  /** In the focused workspace (or the focused workspace is unknown). */
  private inFocus(a: AgentInfo): boolean {
    return this.focusId === null || a.workspace === this.focusId
  }

  /** The focused workspace's agents for the split warning (all known ones while the focused workspace is unknown). */
  splitAgents(now = Date.now()): SplitAgent[] {
    return this.known(now).filter(([, a]) => this.inFocus(a)).map(([sessionId, a]) => ({ sessionId, kind: a.kind, state: a.state, since: a.since }))
  }

  /** Counts for the W1 log line (split.ts w1Line). */
  splitCounts(now = Date.now()): SplitCounts {
    const all = this.known(now)
    return {
      agents: all.length, withSession: all.filter(([id]) => id !== null).length,
      hooked: all.filter(([, a]) => a.kind !== null && HOOKED_AGENTS.includes(a.kind)).length, focused: all.filter(([, a]) => this.inFocus(a)).length
    }
  }

  /**
   * Keeps what Orca says of an agent: under its session id when it has one (taking over what was
   * known of it by terminal or pane), else by terminal or pane; null when Orca names it by neither.
   */
  private record(ids: AgentIds, state: AgentState, at: number, kind: string | null, workspace: string | null, started = at): AgentInfo | null {
    const keys = anonymousKeys(ids)
    const earlier = keys.map((k) => this.anonymous.get(k)).find((a) => a !== undefined)
    for (const k of keys) this.anonymous.delete(k)
    if (ids.sessionId) {
      const next = nextAgent(this.agents.get(ids.sessionId) ?? earlier, state, at, kind, workspace, started)
      this.agents.set(ids.sessionId, next)
      return next
    }
    if (!keys.length) return null
    const next = nextAgent(earlier, state, at, kind, workspace, started)
    this.anonymous.set(keys[0]!, next)
    return next
  }

  /** A status event: kept with what is known of the agent; an active one of unknown kind in the focused workspace asks `agents.list` again. */
  private onAgentEvent(p: AgentEvent): void {
    const at = p.receivedAt || Date.now()
    const next = this.record({ sessionId: p.sessionId, terminal: p.terminalId, pane: p.paneKey }, p.state, at, null, p.workspaceListId ?? p.workspaceId ?? null)
    if (!next) return
    const focused = this.focusId === null || next.workspace === null || next.workspace === this.focusId
    if (next.kind === null && next.state !== 'done' && focused) this.relist()
    this.schedulePost()
  }

  /** Lists the focused workspace's agents again, at most once per AGENT_RELIST_MS. */
  private relist(): void {
    if (this.relistTimer) return
    const wait = Math.max(0, this.lastList + AGENT_RELIST_MS - Date.now())
    this.relistTimer = setTimeout(() => {
      this.relistTimer = null
      void this.loadAgents()
    }, wait)
  }

  start(): void {
    if (this.canWorkspace) {
      this.disposers.push(this.host.on('workspace.changed', (p: { context: WorkspaceContext }) => void this.focus(p.context)))
      void this.loadProjects()
      void this.readFocus()
    } else {
      this.settleFirst(null)
    }
    if (this.canAgents) {
      this.disposers.push(this.host.on('agent.status.changed', (p: AgentEvent) => this.onAgentEvent(p)))
      void this.loadAgents()
      if (this.canWorkspace) void this.scan()
    }
  }

  /** Once at start: every busy workspace's agents, so their tasks can name the workspace (orca-links.ts). */
  private async scan(): Promise<void> {
    try {
      const now = Date.now()
      const listed = await scanAgents(this.host, this.names, (workspace, a) => {
        if (!a.sessionId) return
        const started = Math.min(now, a.stateStartedAt || now)
        this.agents.set(a.sessionId, nextAgent(this.agents.get(a.sessionId), a.state as AgentState, now, a.agent ?? null, workspace, started))
      })
      if (listed) this.schedulePost(0)
    } catch (error) {
      this.host.log(`agent scan failed: ${(error as Error).message}`)
    }
  }

  /** The focused workspace now, without waiting for a `workspace.changed` event. */
  private async readFocus(): Promise<void> {
    if (!this.offers('workspace.readContext')) return
    const seq = this.focusSeq
    try {
      const context = (await this.host.call('workspace.readContext')) as WorkspaceContext
      if (seq === this.focusSeq) await this.focus(context)  // else a workspace.changed event came first
    } catch (error) {
      this.host.log(`workspace context failed: ${(error as Error).message}`)
      this.settleFirst(this.host_)
    }
  }

  /** Looks up the focused workspace's project and host; retried once (Orca may still be reloading us). */
  async focus(context: WorkspaceContext, retry = true): Promise<void> {
    const seq = ++this.focusSeq
    try {
      const list = (await this.host.call('workspace.list')) as WorkspaceList
      if (seq !== this.focusSeq) return  // a newer focus is being looked up
      for (const r of list.workspaces) this.names.set(r.id, r.name)
      const match = matchWorkspace(context, list.workspaces, list.truncated === true)
      this.logMatch(context, match, list.truncated === true)
      const row = match.row
      const next = row?.projectId ? { id: row.projectId, name: row.project ?? row.name } : null
      this.settleFirst(match.host)
      const focusId = context?.workspaceId ?? null
      if (focusId !== this.focusId) {
        this.focusId = focusId
        if (this.canAgents) void this.loadAgents()  // the new workspace's agents and their kinds
      }
      if (next?.id === this.project?.id && match.host === this.host_) return
      this.project = next
      this.host_ = match.host
      this.schedulePost(0)
    } catch (error) {
      if (seq !== this.focusSeq) return
      if (retry) setTimeout(() => { if (seq === this.focusSeq) void this.focus(context, false) }, 3_000)
      else {
        this.host.log(`workspace lookup failed: ${(error as Error).message}`)
        this.settleFirst(this.host_)
      }
    }
  }

  /** One line per focus change (host id, id found, list truncated); never a path or a name. */
  private logMatch(context: WorkspaceContext, match: WorkspaceMatch, truncated: boolean): void {
    const which = context ? (context.workspaceId ?? `${context.displayName}|${context.branch}`) : ''
    const id = context?.workspaceId ? (match.found ? 'found' : 'not listed') : 'absent'
    const line = context
      ? `workspace host: ${hostLabel(match.row?.hostId)}, id ${id}, truncated ${truncated} -> ${match.host ?? 'unknown'}`
      : 'workspace host: no workspace focused'
    const key = `${which}|${line}`
    if (key === this.lastLog) return
    this.lastLog = key
    this.host.log(line)
  }

  private async loadProjects(): Promise<void> {
    if (!this.offers('project.list')) return
    try {
      const list = (await this.host.call('project.list')) as { projects: { id: string; name: string; hidden?: boolean }[] }
      this.projects = list.projects.filter((p) => !p.hidden).map((p) => ({ id: p.id, name: p.name }))
      this.schedulePost(0)
    } catch (error) {
      this.host.log(`project list failed: ${(error as Error).message}`)
    }
  }

  private async loadAgents(): Promise<void> {
    try {
      this.lastList = Date.now()
      const workspace = this.focusId  // agents.list lists the focused workspace's agents
      const list = (await this.host.call('agents.list')) as { agents: AgentRow[] }
      const now = Date.now()
      for (const a of list.agents) {
        const started = Math.min(now, a.stateStartedAt || now)
        this.record({ sessionId: a.sessionId, terminal: a.terminalId }, a.state, now, a.agent ?? null, workspace, started)
      }
      this.relistAgain(now)
      this.schedulePost(0)
    } catch (error) {
      const line = `agent list failed: ${(error as Error).message}`
      if (line !== this.lastAgentError) this.host.log(line)  // relists may repeat it
      this.lastAgentError = line
    }
  }

  /** Lists again (AGENT_RELIST_TRIES at most in a row) while an active agent in the focused workspace has no kind yet. */
  private relistAgain(now: number): void {
    const unknown = this.splitAgents(now).some((a) => a.kind === null && a.state !== 'done')
    if (!unknown) this.relistTries = 0
    else if (this.relistTries++ < AGENT_RELIST_TRIES) this.relist()
  }

  /** Coalesces bursts of agent events into one post. */
  private schedulePost(delay = 400): void {
    if (this.postTimer) return
    this.postTimer = setTimeout(() => {
      this.postTimer = null
      this.host.post(this.view())
    }, delay)
  }

  dispose(): void {
    for (const d of this.disposers) d.dispose()
    this.disposers = []
    if (this.postTimer) clearTimeout(this.postTimer)
    this.postTimer = null
    if (this.relistTimer) clearTimeout(this.relistTimer)
    this.relistTimer = null
  }
}
