// The worker's export state: runs `tm export graph`, keeps the latest snapshot, coalesces
// refreshes, and watches the vault. Panels hear changes through `post`.
import { hostname } from 'node:os'
import type { Split, Status } from '../protocol'
import { readConfig, readRoute, realmList, withRoute, type Route } from './config'
import { runExport } from './exporter'
import type { GraphDoc } from '../contract'
import type { NoteText } from './notes'
import { DEMO_KEY, demoGraph } from './demo'
import { Snapshot } from './snapshot'
import { resolveSource, type Exporter, type Source } from './source'
import { SourceLog } from './source-log'
import { producerState } from './producer'
import { toolLeaseState } from './tool-lease'
import { agentsState } from './agents'
import { HOOKED_AGENTS, nextSplitCheck, splitWarning, w1Line, type SplitAgent, type SplitCounts, type SplitInput } from './split'

/** Shortest gap between two exports started by vault changes. */
export const MIN_GAP_MS = 3_000

/** Shortest gap between two W1 debug lines (split.ts w1Line); a change held back is logged on the next check after it. */
export const W1_LOG_GAP_MS = 5_000

/** With source `auto`, how long the first export waits for Orca to say where the focused workspace runs. */
export const FIRST_FOCUS_WAIT_MS = 2_000

type WorkspaceHost = 'local' | 'remote' | null

export type Host = {
  settings: { get(): Promise<Record<string, unknown>> }
  post(event: 'tram.status' | 'tram.updated', status: Status): void
  log(message: string): void
  /** Where the focused workspace runs, once Orca's first answer is in (none: never waits). */
  firstFocus?: () => Promise<WorkspaceHost>
  /** tm-route's config (tests pass their own; default: ~/.taskmem/route.json). */
  readRoute?: () => Route
  /** This computer's host name for the split's host rules (tests pass their own; default: os.hostname()). */
  thisHost?: string
  /** The plugin's own storage (storage:own), where demo mode is remembered (demo.ts DEMO_KEY); none: never in demo. */
  storage?: { get(key: string): Promise<unknown>; set(key: string, value: unknown): Promise<void> }
}

const sameSplit = (a: Split | undefined, b: Split | undefined) => a?.level === b?.level && a?.text === b?.text

export function emptyStatus(): Status {
  return {
    phase: 'loading', message: 'Starting', tmPath: '', vault: '', sshHost: '', mode: 'auto', source: '', generated: null, pages: 0, realms: [],
    stats: null, warnings: []
  }
}

function warningText(w: GraphDoc['warnings'][number] | string): string {
  return typeof w === 'string' ? w : `${w.code} ${w.path}`
}

export class Controller {
  snapshot: Snapshot | null = null
  status: Status = emptyStatus()
  private running: Promise<Status> | null = null
  private again = false
  private lastRun = 0
  private stopWatch: (() => void) | null = null
  private watched = ''
  private source: Source | null = null
  private workspaceHost: WorkspaceHost = null
  private focusWaited = false
  private routeMode: Route['mode'] | null = null
  private agents: SplitAgent[] = []
  private splitTimer: ReturnType<typeof setTimeout> | null = null
  private counts: SplitCounts | null = null
  private w1Key = ''
  private w1LoggedAt = 0
  private w1Timer: ReturnType<typeof setTimeout> | null = null
  private readonly thisHost: string
  private readonly sources: SourceLog
  /** Showing the synthetic demo graph (demo.ts) instead of a vault; never both. */
  demo = false

  constructor(private readonly host: Host, private readonly exporter: Exporter = runExport) {
    this.thisHost = host.thisHost ?? hostname()
    this.sources = new SourceLog((message) => host.log(message))
  }

  private publish(event: 'tram.status' | 'tram.updated', status: Status): void {
    this.status = this.withSplit(status)
    this.host.post(event, this.status)
  }

  /** `status` with the vault-split warning for it (src/worker/split.ts) and the source change note (source-log.ts); re-arms the W1 grace timer. */
  private withSplit(status: Status): Status {
    if (status.demo) return status  // no vault, so no split and no source change to report
    const input = this.splitInput(status)
    const now = input.now
    const split = splitWarning(input)
    this.logW1(input)
    if (this.splitTimer) clearTimeout(this.splitTimer)
    const wait = nextSplitCheck(this.agents, now, input.sessions)
    this.splitTimer = wait === null ? null : setTimeout(() => { this.splitTimer = null; this.recheckSplit() }, wait + 50)
    const { split: _old, sourceChange: _note, ...rest } = status
    const sourceChange = this.sources.notice
    return { ...rest, ...(split ? { split } : {}), ...(sourceChange ? { sourceChange } : {}) }
  }

  /**
   * Recomputes the split for the current status and tells the panel when it changed. While an
   * export runs it waits (unless `now`): the export's own status brings the split for the vault it reads.
   */
  private recheckSplit(now = false): void {
    if (this.running && !now) return
    const next = this.withSplit(this.status)
    const changed = !sameSplit(next.split, this.status.split)
    this.status = next
    if (changed) this.host.post('tram.status', next)
  }

  /** The focused workspace's agents (src/worker/orca-context.ts) changed: the W1 rule may change. `counts`: all agents, for the W1 log line. */
  setAgents(agents: SplitAgent[], counts?: SplitCounts): void {
    this.agents = agents
    this.counts = counts ?? null
    this.recheckSplit()
  }

  /** What the split rules (split.ts) need for `status`, now. */
  private splitInput(status: Status): SplitInput {
    const sessions = this.snapshot?.doc.nodes.filter((n) => n.kind === 'session' || n.kind === 'sub') ?? null
    return {
      shown: status.source, routeMode: this.routeMode ?? null, workspaceHost: this.workspaceHost, sessions, agents: this.agents, now: Date.now(),
      thisHost: this.thisHost
    }
  }

  /** The W1 debug line when what W1 sees changed, at most once per W1_LOG_GAP_MS (a change held back is logged after the gap); only once Orca told us of an agent. */
  private logW1(input: SplitInput): void {
    const hooked = input.agents.filter((a) => a.kind !== null && HOOKED_AGENTS.includes(a.kind)).length
    const counts = this.counts ?? { agents: input.agents.length, withSession: input.agents.filter((a) => a.sessionId).length, hooked, focused: input.agents.length }
    if (!counts.agents && !this.w1Key) return
    const { line, key } = w1Line(input, counts)
    if (key === this.w1Key) return
    const wait = this.w1LoggedAt + W1_LOG_GAP_MS - input.now
    if (wait > 0) {
      this.w1Timer ??= setTimeout(() => { this.w1Timer = null; this.logW1(this.splitInput(this.status)) }, wait)
      return
    }
    this.w1Key = key
    this.w1LoggedAt = input.now
    this.host.log(line)
  }

  private watchFor(source: Source | null): void {
    const key = source?.key ?? ''
    if (this.watched === key) return
    this.stopWatch?.()
    this.watched = key
    this.stopWatch = source ? source.watch(() => void this.schedule(), (m) => this.host.log(m)) : null
  }

  /** Where the focused workspace runs; with source `auto` a change may switch the vault. */
  setWorkspaceHost(host: WorkspaceHost): void {
    if (host === this.workspaceHost) return
    this.workspaceHost = host
    if (this.status.mode === 'auto') void this.refresh()
    else this.recheckSplit()
  }

  /** A note's text from wherever the graph came from. */
  readNote(rel: string): Promise<NoteText> {
    if (!this.source) return Promise.reject(new Error('TaskMem is not set up yet'))
    return this.source.readNote(rel)
  }

  /** TaskMem's brief for one task, from wherever the graph came from (Copy brief). */
  readBrief(taskId: string): Promise<string> {
    if (!this.source) return Promise.reject(new Error('TaskMem is not set up yet'))
    return this.source.brief(taskId)
  }

  private ready(snap: Snapshot, source: Source): Status {
    return {
      phase: 'ready', message: '', tmPath: source.tmPath, vault: source.vault, sshHost: source.sshHost,
      mode: this.status.mode, source: source.sshHost ? 'remote' : 'local', generated: snap.generated, pages: snap.pages.length,
      realms: snap.doc.realms, stats: snap.doc.stats, warnings: snap.doc.warnings.slice(0, 20).map(warningText),
      toolLease: toolLeaseState(snap.doc), agents: agentsState(snap.doc, { remote: Boolean(source.sshHost), route: this.routeMode !== null }),
      producer: producerState(snap.doc)
    }
  }

  /** Before the first `auto` export: waits up to FIRST_FOCUS_WAIT_MS for the focused workspace's host. */
  private async awaitFirstFocus(mode: Status['mode']): Promise<void> {
    if (this.focusWaited || mode !== 'auto' || !this.host.firstFocus) return
    this.focusWaited = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const late = new Promise<undefined>((resolve) => { timer = setTimeout(() => resolve(undefined), FIRST_FOCUS_WAIT_MS) })
    const host = await Promise.race([this.host.firstFocus(), late])
    clearTimeout(timer)
    if (host !== undefined) this.workspaceHost = host
  }

  /** Turns demo mode on or off (remembered in storage) and shows the demo graph or the vault. */
  async setDemo(on: boolean): Promise<Status> {
    await this.host.storage?.set(DEMO_KEY, on)
    return this.refresh()
  }

  private async demoOn(): Promise<boolean> {
    try {
      return (await this.host.storage?.get(DEMO_KEY)) === true
    } catch {
      return false
    }
  }

  /** Reads demo mode from storage; a switch either way drops the snapshot and the demo mark. True while the demo is on. */
  private async switchDemo(): Promise<boolean> {
    const demo = await this.demoOn()
    if (demo !== this.demo) {
      this.snapshot = null  // the demo graph and a vault's graph never share a snapshot
      this.demo = demo
    }
    const { demo: _demo, ...status } = this.status
    this.status = status
    return demo
  }

  /** The demo graph: built in memory, nothing run, read or watched (the guard's checks never come into it). */
  private exportDemo(): Status {
    this.source = null
    this.watchFor(null)
    const fresh = !this.snapshot
    if (fresh) this.snapshot = new Snapshot(demoGraph())
    const snap = this.snapshot as Snapshot
    const status: Status = {
      phase: 'ready', message: '', tmPath: '', vault: '', sshHost: '', mode: this.status.mode, source: '', generated: snap.generated,
      pages: snap.pages.length, realms: snap.doc.realms, stats: snap.doc.stats, warnings: [], demo: true, toolLease: toolLeaseState(snap.doc),
      agents: agentsState(snap.doc), producer: producerState(snap.doc)
    }
    if (fresh) this.publish('tram.updated', status)
    else this.status = status
    return this.status
  }

  private async exportOnce(): Promise<Status> {
    this.lastRun = Date.now()
    if (await this.switchDemo()) return this.exportDemo()
    const route = (this.host.readRoute ?? readRoute)()
    this.routeMode = route.mode ?? null
    const config = withRoute(await readConfig(this.host.settings), route)
    await this.awaitFirstFocus(config.source)
    const found = resolveSource(config, this.workspaceHost, this.exporter, route.mode)
    this.status = { ...this.status, mode: config.source, side: undefined }
    if (!('source' in found)) {
      this.source = null
      this.watchFor(null)
      this.publish('tram.status', {
        ...this.status, tmPath: found.tmPath, vault: found.vault, sshHost: config.sshHost, source: '', side: found.side,
        phase: 'unconfigured', message: found.missing.join('; ')
      })
      return this.status
    }
    const source = found.source
    this.sources.use(source)
    if (this.source?.key !== source.key) this.snapshot = null
    this.source = source
    this.watchFor(source)
    const base = {
      ...this.status, tmPath: source.tmPath, vault: source.vault, sshHost: source.sshHost, source: source.sshHost ? 'remote' as const : 'local' as const
    }
    if (!this.snapshot) {
      const where = source.sshHost ? `Reading the vault on ${source.sshHost}` : 'Reading the vault'
      this.publish('tram.status', { ...base, phase: 'loading', message: where })
    }
    try {
      const doc = await source.export(realmList(config.realms), true)  // the panel's filter hides archived notes
      const unchanged = this.snapshot?.sameAs(doc) ?? false
      if (!unchanged) this.snapshot = new Snapshot(doc)
      const status = this.ready(this.snapshot as Snapshot, source)
      if (!unchanged) this.publish('tram.updated', status)
      else {
        this.status = { ...status, split: this.status.split }
        this.recheckSplit(true)  // the route mode or the workspace may have changed without the graph
      }
    } catch (error) {
      this.publish('tram.status', { ...base, phase: 'error', message: (error as Error).message })
    }
    return this.status
  }

  /** Runs an export, or queues one more after the one in flight; resolves when the latest is done. */
  refresh(): Promise<Status> {
    if (this.running) {
      this.again = true
      return this.running
    }
    this.running = (async () => {
      let status = await this.exportOnce()
      while (this.again) {
        this.again = false
        status = await this.exportOnce()
      }
      this.running = null
      return status
    })()
    return this.running
  }

  /** The current status; the first call (or one after a failure) starts an export. */
  current(): Promise<Status> {
    if (this.running) return this.running
    return this.snapshot ? Promise.resolve(this.status) : this.refresh()
  }

  private async schedule(): Promise<void> {
    const wait = this.lastRun + MIN_GAP_MS - Date.now()
    if (wait > 0) await new Promise((r) => setTimeout(r, wait))
    await this.refresh()
  }

  dispose(): void {
    this.stopWatch?.()
    this.stopWatch = null
    this.watched = ''
    if (this.splitTimer) clearTimeout(this.splitTimer)
    this.splitTimer = null
    if (this.w1Timer) clearTimeout(this.w1Timer)
    this.w1Timer = null
  }
}
