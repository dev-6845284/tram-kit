// TRAM Kit worker: runs `tm export graph` (read-only), keeps the latest snapshot, answers the
// panels' requests and re-exports when the vault changes. Orca transpiles this file on load.
import type { OrcaWorkerApi } from 'orca/worker'
import type { BriefView, Config, NoteView, OrcaContextView } from '../protocol'
import { briefTaskId, clipBrief } from './brief'
import { DEFAULT_CONFIG, readConfig } from './config'
import { Controller } from './controller'
import { DEMO_AGENTS, demoNote } from './demo'
import { demoBrief } from './demo-brief'
import { AGENT_TTL_MS, OrcaContext } from './orca-context'
import type { Snapshot } from './snapshot'
import { checkCompat, describeCompat } from './compat'
import { DISPLAY_SETTINGS, displaySettings } from './display'
import { MOTION_SETTING, motionSetting } from './motion'
import { LEGACY_SETTING, ThemeImporter } from './theme-import'
import { ThemeUploads } from './theme-upload'
import { STATUS_BAR_SETTING, StatusBar, liveAgents, sessionCodenames, statusBarMode, statusItem, type StatusItem } from './status-bar'
import { readTrigger, VaultSwitchLog } from './vault-switch'

let active: { ctl: Controller; context: OrcaContext; bar: StatusBar } | null = null

function fail(code: string, message: string): Error {
  return Object.assign(new Error(message), { code })
}

function need(ctl: Controller): Snapshot {
  if (!ctl.snapshot) throw fail('unavailable', 'No graph yet: the export has not finished.')
  return ctl.snapshot
}

async function note(ctl: Controller, key: string): Promise<NoteView> {
  const node = need(ctl).byKey.get(key) ?? null
  if (!node) return { key, node: null, body: '', front: '', truncated: false, error: 'Not in the graph.' }
  try {
    return { key, node, ...(ctl.demo ? demoNote(node) : await ctl.readNote(node.path)) }
  } catch (error) {
    return { key, node, body: '', front: '', truncated: false, error: (error as Error).message }
  }
}

/** Copy brief for a task node: `tm task brief` from the graph's source, or the demo's synthetic brief. */
async function brief(ctl: Controller, key: string): Promise<BriefView> {
  const snap = need(ctl)
  const node = snap.byKey.get(key) ?? null
  if (node?.kind === 'task' && ctl.demo) return { key, ...clipBrief(demoBrief(node, snap.doc)), demo: true }
  const taskId = node?.kind === 'task' ? briefTaskId(key) : null
  if (!taskId) return { key, text: '', truncated: false, error: 'Not a task in the graph.' }
  try {
    return { key, ...clipBrief(await ctl.readBrief(taskId)) }
  } catch (error) {
    return { key, text: '', truncated: false, error: (error as Error).message }
  }
}

function handleGraph(orca: OrcaWorkerApi, ctl: Controller): void {
  orca.panels.handle('tram.status', () => ctl.current())
  orca.panels.handle('tram.refresh', () => ctl.refresh())
  orca.panels.handle('tram.page', async ({ page, generated }) => {
    const snap = need(ctl)
    if (generated !== snap.generated) throw fail('conflict', 'The graph changed; start again from page 0.')
    const one = snap.pages[page]
    if (!one) throw fail('invalid_params', `no page ${page}`)
    return { generated, page, pages: snap.pages.length, nodes: one.nodes, edges: one.edges }
  })
  orca.panels.handle('tram.note', ({ key }) => note(ctl, key))
  orca.panels.handle('tram.brief', ({ key }) => brief(ctl, String(key)))
}

/** Orca's view for the panel; in demo mode only the demo's own agents (demo.ts), never Orca's real ones. */
function contextFor(ctl: Controller, view: OrcaContextView): OrcaContextView {
  return ctl.demo ? { ...view, agents: { ...DEMO_AGENTS } } : view
}

function handleDemo(orca: OrcaWorkerApi, ctl: Controller, context: OrcaContext): void {
  orca.panels.handle('tram.demo', async ({ on }) => {
    const status = await ctl.setDemo(on === true)
    orca.panels.post('tram.context', contextFor(ctl, context.view()))
    return status
  })
}

function handleSetup(orca: OrcaWorkerApi, ctl: Controller, context: OrcaContext, switches: VaultSwitchLog): void {
  orca.panels.handle('tram.config', async (input) => {
    const trigger = readTrigger(input?.trigger)
    if (trigger && typeof input?.source === 'string') switches.expect(input.source, trigger)
    for (const key of Object.keys(DEFAULT_CONFIG) as (keyof Config)[]) {
      if (input && typeof input[key] === 'string') await orca.settings.set(key, input[key] as string)
    }
    const config = await readConfig(orca.settings)
    // Logged here too in case Orca does not echo the plugin's own write to onDidChange; a second call logs nothing.
    if (typeof input?.source === 'string') switches.changed(config.source)
    return config
  })
  orca.panels.handle('tram.log', ({ message }, { panel }) => {
    orca.log(`[${panel.contributionId}] ${String(message).slice(0, 4000)}`)
    return { ok: true as const }
  })
  orca.panels.handle('tram.context', () => contextFor(ctl, context.view()))
  orca.panels.handle('tram.motion', async () => ({ motion: motionSetting(await orca.settings.get()) }))
  orca.panels.handle('tram.display', async () => displaySettings(await orca.settings.get()))
}

function handleThemes(orca: OrcaWorkerApi): ThemeImporter {
  const themes = new ThemeImporter({
    storage: orca.storage as ConstructorParameters<typeof ThemeImporter>[0]['storage'],
    settings: { get: () => orca.settings.get(), set: (key, value) => orca.settings.set(key, value) },
    post: (result) => orca.panels.post('tram.themes', result),
    log: (message) => orca.log(message)
  })
  const uploads = new ThemeUploads(themes)
  orca.panels.handle('tram.themeAdd', (input) => uploads.add(input))
  orca.panels.handle('tram.themeRemove', ({ id }) => themes.remove(String(id)))
  return themes
}

/** The status bar item (status-bar.ts): agents from the context, task codenames from the latest export. */
function statusBar(orca: OrcaWorkerApi, ctl: Controller, context: () => OrcaContext | null): StatusBar {
  let codes = { generated: '', names: new Map<string, string>() }
  let exported = false
  const read = async (): Promise<StatusItem> => {
    const snap = ctl.snapshot
    if (snap && snap.generated !== codes.generated) codes = { generated: snap.generated, names: sessionCodenames(snap.doc) }
    const ctx = context()
    const item = statusItem({
      agents: ctx ? liveAgents(ctx.agents, AGENT_TTL_MS) : [], codenames: codes.names, workspaces: ctx?.names ?? new Map(),
      mode: statusBarMode(await orca.settings.get())
    })
    // The worker may run for the item alone (panel never opened): export once so the tooltip can name tasks.
    if (item.visible && !snap && !exported) {
      exported = true
      void ctl.current()
    }
    return item
  }
  return new StatusBar({
    call: (method, params) => (orca.host.call as (m: string, p?: unknown) => Promise<unknown>)(method, params),
    has: () => typeof orca.host.has !== 'function' || orca.host.has('statusBar.update'),
    log: (message) => orca.log(message)
  }, read)
}

/**
 * A setting changed. Motion, Text size and High contrast graph only tell the panel, Status bar only redraws the item; clearing the old themePackage path at start is not
 * a reason to export again; every other setting is about the vault, so the export runs again.
 */
async function onSetting(orca: OrcaWorkerApi, ctl: Controller, bar: StatusBar, key: string | undefined, switches: VaultSwitchLog): Promise<void> {
  if (key === LEGACY_SETTING) return
  if (key === 'source') return onSource(orca, ctl, switches)
  if (key === STATUS_BAR_SETTING) return bar.refresh()
  if (key === MOTION_SETTING) {
    orca.panels.post('tram.motion', { motion: motionSetting(await orca.settings.get()) })
    return
  }
  if (key && DISPLAY_SETTINGS.includes(key)) {
    orca.panels.post('tram.display', displaySettings(await orca.settings.get()))
    return
  }
  await ctl.refresh()
}

/**
 * The Vault setting changed, from the panel or elsewhere: logs the switch, tells the panels to
 * redraw their vault buttons, reads the vault it names and posts the status even when the graph is
 * the same (so no button stays highlighted for the old value).
 */
async function onSource(orca: OrcaWorkerApi, ctl: Controller, switches: VaultSwitchLog): Promise<void> {
  const source = (await readConfig(orca.settings)).source
  switches.changed(source)
  orca.panels.post('tram.source', { source })
  orca.panels.post('tram.status', await ctl.refresh())
}

export default function activate(orca: OrcaWorkerApi): void {
  // Self-check first: an Orca update that dropped something is named in the log and the panel.
  const compat = checkCompat(orca as unknown as Parameters<typeof checkCompat>[0])
  orca.log(describeCompat(compat))
  let context: OrcaContext | null = null
  let bar: StatusBar | null = null
  const ctl = new Controller({
    settings: orca.settings,
    post: (event, status) => {
      orca.panels.post(event, status)
      bar?.refresh()  // a new export may attach agents to other tasks
    },
    log: (message) => orca.log(message),
    firstFocus: () => context?.firstFocus ?? Promise.resolve(null),
    storage: { get: (key) => orca.storage.get(key), set: (key, value) => orca.storage.set(key, value as never) }
  })
  context = new OrcaContext({
    granted: orca.grantedCapabilities,
    has: (method) => typeof orca.host.has !== 'function' || orca.host.has(method),
    call: (method, params) => (orca.host.call as (m: string, p?: unknown) => Promise<unknown>)(method, params),
    minor: typeof orca.api?.minor === 'number' ? orca.api.minor : undefined,
    on: (event, handler) => orca.events.on(event, handler as (p: unknown) => void),
    post: (view) => {
      ctl.setWorkspaceHost(view.host)
      if (context) ctl.setAgents(context.splitAgents(), context.splitCounts())
      orca.panels.post('tram.context', contextFor(ctl, view))
      bar?.refresh()
    },
    log: (message) => orca.log(message)
  })
  bar = statusBar(orca, ctl, () => context)
  active = { ctl, context, bar }
  handleGraph(orca, ctl)
  const switches = new VaultSwitchLog((message) => orca.log(message))
  void readConfig(orca.settings).then((c) => switches.prime(c.source), () => {})
  handleSetup(orca, ctl, context, switches)
  handleDemo(orca, ctl, context)
  orca.panels.handle('tram.compat', () => compat)
  const themes = handleThemes(orca)
  context.start()
  bar.refresh()  // hides the manifest's placeholder item until an agent works or waits
  orca.settings.onDidChange((change) => void onSetting(orca, ctl, bar!, change?.key, switches))
  void themes.startup()
}

export function deactivate(): void {
  active?.ctl.dispose()
  active?.context.dispose()
  active?.bar.dispose()
  active = null
}
