// The TRAM status bar item (orca-plugin.json `contributes.statusBarItems`, id `agents`): how many
// Orca agents work and how many wait for a person, across every workspace Orca has told the worker
// about, with each agent's TaskMem task codename in the tooltip. Pressing it runs the declarative
// `tram.toggleSidebar` command (Orca's `sidebar.right.toggle`; Orca has no call that picks a
// plugin's panel tab). The worker changes the item with `statusBar.update` (no capability, desktop
// only), only when what it shows changed and at most once per STATUS_MIN_GAP_MS.
import type { GraphDoc, GraphNode } from '../contract'
import type { AgentState } from '../protocol'

export const STATUS_BAR_SETTING = 'statusBar'
export const STATUS_ITEM_ID = 'agents'
/** Shortest gap between two `statusBar.update` calls; changes in between are sent together after it. */
export const STATUS_MIN_GAP_MS = 1_000
/** Agents listed in the tooltip; the rest are counted. */
export const TOOLTIP_AGENTS = 10
const MAX_CODENAME = 40

/** `agents`: shown only while an agent works or waits; `always`: also when idle; `off`: hidden. */
export type StatusBarMode = 'agents' | 'always' | 'off'

/** One Orca agent as the worker knows it (orca-context.ts). */
export type BarAgent = { sessionId: string; state: AgentState; kind: string | null; workspace: string | null; since: number }

/** The fields sent to `statusBar.update`. */
export type StatusItem = { id: string; text: string; icon: 'agent'; tone: 'neutral' | 'warning'; tooltip: string; visible: boolean }

export type BarInput = {
  agents: BarAgent[]
  /** AI session id -> TaskMem task codename (sessionCodenames). */
  codenames: Map<string, string>
  /** Orca workspace id -> name. */
  workspaces: Map<string, string>
  mode: StatusBarMode
}

/** The Status bar setting from raw settings: a known mode, else `agents`. */
export function statusBarMode(raw: Record<string, unknown> | null | undefined): StatusBarMode {
  const value = raw?.[STATUS_BAR_SETTING]
  return value === 'always' || value === 'off' ? value : 'agents'
}

/** A task title's codename: the part before ` - ` (`STATUS BAR - …` -> `STATUS BAR`), else the title, shortened. */
export function codename(title: string): string {
  const cut = title.indexOf(' - ')
  const name = (cut > 0 ? title.slice(0, cut) : title).trim()
  return name.length > MAX_CODENAME ? `${name.slice(0, MAX_CODENAME - 1)}…` : name
}

/** Session/sub node key -> the task node it is attached to (its `task` link). */
function attachedTasks(doc: GraphDoc, byKey: Map<string, GraphNode>): Map<string, GraphNode> {
  const out = new Map<string, GraphNode>()
  for (const e of doc.edges) {
    const task = e.type === 'task' ? byKey.get(e.target) : undefined
    if (task?.kind === 'task') out.set(e.source, task)
  }
  return out
}

/** Rank of a node for one session id: the main session first, then live subs, then ended ones. */
const rank = (n: GraphNode) => (n.kind === 'session' ? 0 : n.ended ? 2 : 1)

/**
 * AI session id -> the codename of the TaskMem task its agent works on: the main session's task,
 * else a sub-agent's (sub nodes share the main session's id). Pure.
 */
export function sessionCodenames(doc: GraphDoc | null | undefined): Map<string, string> {
  const out = new Map<string, string>()
  if (!doc) return out
  const byKey = new Map(doc.nodes.map((n) => [n.key, n]))
  const tasks = attachedTasks(doc, byKey)
  const best = new Map<string, GraphNode>()
  for (const n of doc.nodes) {
    if (!n.session_id || !tasks.has(n.key)) continue
    const prev = best.get(n.session_id)
    if (!prev || rank(n) < rank(prev)) best.set(n.session_id, n)
  }
  for (const [id, n] of best) out.set(id, codename(tasks.get(n.key)!.title))
  return out
}

const needsPerson = (state: AgentState) => state === 'waiting' || state === 'blocked'

/** The status bar text: `3 working · 1 waiting`, counts of 0 left out; `TRAM idle` with neither. */
export function statusText(working: number, waiting: number): string {
  const parts = [working ? `${working} working` : '', waiting ? `${waiting} waiting` : ''].filter(Boolean)
  return parts.length ? parts.join(' · ') : 'TRAM idle'
}

/** One tooltip line: `Waiting: STATUS BAR · claude · tram-kit`. */
function agentLine(a: BarAgent, input: BarInput): string {
  const what = input.codenames.get(a.sessionId) ?? 'no TaskMem task'
  const where = a.workspace ? input.workspaces.get(a.workspace) : undefined
  const state = needsPerson(a.state) ? 'Waiting' : 'Working'
  return [`${state}: ${what}`, a.kind, where].filter(Boolean).join(' · ')
}

/** The tooltip: a summary line, waiting agents first (longest waiting first), then working ones, then what a press does. */
function tooltip(active: BarAgent[], input: BarInput, text: string): string {
  const sorted = [...active].sort((a, b) => Number(needsPerson(b.state)) - Number(needsPerson(a.state)) || a.since - b.since)
  const lines = sorted.slice(0, TOOLTIP_AGENTS).map((a) => agentLine(a, input))
  if (sorted.length > TOOLTIP_AGENTS) lines.push(`and ${sorted.length - TOOLTIP_AGENTS} more`)
  const head = active.length ? `TRAM Kit agents: ${text}` : 'TRAM Kit: no agent is working or waiting'
  return [head, ...lines, 'Press to show or hide the right sidebar (TRAM is one of its tabs)'].join('\n')
}

/** The worker's agent map (orca-context.ts) as a list, without agents Orca has not heard from for `ttl`. */
export function liveAgents(
  agents: Map<string, { state: AgentState; at: number; kind: string | null; workspace: string | null; since: number }>, ttl: number, now = Date.now()
): BarAgent[] {
  const out: BarAgent[] = []
  for (const [sessionId, a] of agents) if (now - a.at < ttl) out.push({ sessionId, state: a.state, kind: a.kind, workspace: a.workspace, since: a.since })
  return out
}

/** What the item shows for these agents. Pure. */
export function statusItem(input: BarInput): StatusItem {
  const active = input.agents.filter((a) => a.state !== 'done')
  const waiting = active.filter((a) => needsPerson(a.state)).length
  const text = statusText(active.length - waiting, waiting)
  const visible = input.mode === 'always' || (input.mode === 'agents' && active.length > 0)
  return { id: STATUS_ITEM_ID, text, icon: 'agent', tone: waiting ? 'warning' : 'neutral', tooltip: tooltip(active, input, text), visible }
}

/** The slice of the worker API the item needs (a stand-in in tests). */
export type BarHost = {
  call(method: 'statusBar.update', params: StatusItem): Promise<unknown>
  /** Whether this Orca offers `statusBar.update`. */
  has(): boolean
  log(message: string): void
}

/** Sends the item when it changed, at most once per STATUS_MIN_GAP_MS; the newest state wins. */
export class StatusBar {
  private sent = ''
  private lastAt = -Infinity
  private timer: ReturnType<typeof setTimeout> | null = null
  private lastError = ''
  private stopped = false

  constructor(private readonly host: BarHost, private readonly read: () => Promise<StatusItem> | StatusItem) {}

  /** Something the item shows may have changed: send it now or after the gap. */
  refresh(): void {
    if (this.timer || this.stopped || !this.host.has()) return
    const wait = Math.max(0, this.lastAt + STATUS_MIN_GAP_MS - Date.now())
    this.timer = setTimeout(() => {
      this.timer = null
      void this.send()
    }, wait)
  }

  private async send(): Promise<void> {
    try {
      const item = await this.read()
      const key = JSON.stringify(item)
      if (key === this.sent || this.stopped) return
      this.lastAt = Date.now()
      await this.host.call('statusBar.update', item)
      this.sent = key
    } catch (error) {
      const line = `status bar update failed: ${(error as Error).message}`
      if (line !== this.lastError) this.host.log(line)  // e.g. not_permitted outside the desktop app
      this.lastError = line
    }
  }

  dispose(): void {
    this.stopped = true
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
  }
}
