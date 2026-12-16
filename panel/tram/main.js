// TRAM panel: the hierarchy and a note on top, the graph below. Loads the worker's snapshot page
// by page, maps states to stages, and keeps everything in step with vault changes, Orca's theme,
// the focused Orca project (selection sets) and agent status.
import { fetchAll, linkIndex, LONG } from './data.js'
import { wireSearch } from './search-box.js'
import { renderDemoBadge } from './demo.js'
import { cellCounts, FilterModel, renderFilter } from './filter.js'
import { GraphLegend } from './legend.js'
import { AgentHint } from './agent-hint.js'
import { pinnedKeys } from './agent-hint-model.js'
import { renderEmptyNote, renderNote } from './note.js'
import { makeSplit } from './split.js'
import { annotate, restageAgents } from './stages.js'
import { ThemeControl } from './theme-control.js'
import { Forest, Selection } from './tree-model.js'
import { TreeView } from './tree.js'
import { TodoMode } from './todo-mode.js'
import { OrcaLinks } from './orca-links.js'
import { tickedKeep } from './todo-model.js'
import { iconRadios, paintIcons, renderLegend, renderBroken, renderMessage, setIcon, TOP_MODES } from './ui.js'
import { renderFooter, renderVaultMode } from './footer.js'
import { resyncSource, switchTrigger, VaultNotice } from './vault-notice.js'
import { iconTextures } from './textures.js'
import { GraphView } from './view.js'
import { PanelPrefs } from './prefs.js'
import { LayoutStore } from './layout-store.js'
import { brokenMessage, compatNotice, frameProblems } from './compat.js'

const api = window.orca
const $ = (id) => document.getElementById(id)
// An Orca whose frame API lost what the panel needs: say so in the panel and stop (compat.js).
const frameBroken = frameProblems(api)
if (frameBroken.length) {
  renderBroken($('message'), brokenMessage(frameBroken))
  throw new Error(`TRAM Kit: ${frameBroken.join('; ')}`)
}
const TOP_MODE_KEY = 'layout.topMode'
const state = {
  status: null, nodes: [], edges: [], byKey: new Map(), byBase: new Map(), links: new Map(), forest: null,
  loaded: null, loadError: null, loading: null, noteKey: null, results: [], active: -1, firstLoad: true,
  orca: { project: null, projects: [], agents: {} }, base: null, theme: null, notice: '', compat: ''
}
/** A storage read or write failed: to `orca plugin logs` and the status line (SAVED SETS v2). */
const storeError = (e, what) => { report(e, what); state.notice = `${what} not stored: ${e?.message ?? e}`; footer() }
const filter = new FilterModel(api.storage, { onError: (e) => storeError(e, 'Filter') })
const selection = new Selection(api.storage, { onError: (e) => storeError(e, 'Saved selections') })
const layout = new LayoutStore(api.storage, { onError: storeError })  // graph positions, tree folding
// After a vault switch: "Switched to … · Undo"; Undo switches back the same way, without a new notice.
const vaultNotice = new VaultNotice($('vault-notice'), (previous, event) => switchVault(previous, switchTrigger(event, 'undo'), false))

/** Logs a panel error to the console and to `orca plugin logs`. */
function report(error, where) {
  const text = `${where}: ${error?.stack ?? error?.message ?? error}`
  console.error(text)
  void api.plugin.request('tram.log', { message: text }).catch(() => {})
}

// Motion, Text size and High contrast graph, over what the system asks for (prefs.js).
const prefs = await new PanelPrefs(api).load()
const { reducedMotion, highContrast } = prefs
const view = new GraphView($('stage'), { onSelect: (key) => select(key, 'graph'), reducedMotion, textures: await iconTextures() })
const themes = new ThemeControl(api, view, $('stage'), {
  onChange: (reapply) => rethemeAll(reapply), reducedMotion, highContrast,
  log: (message) => void api.plugin.request('tram.log', { message }).catch(() => {})
})
const legend = new GraphLegend($('graph-legend'), $('graph-legend-btn'), view, api.storage)
// Live agents the ticks or the filter hide from the graph: a notice with Show agents (agent-hint.js).
const agentHint = new AgentHint($('agent-hint'), { filter, selection, onShow: () => { void selection.save(); void filter.save(); refreshViews(true) } })
const tree = new TreeView($('tree'), $('tree-bar'), {
  onSelect: (key) => select(key, 'tree'),
  onChecks: () => { void selection.save(); refreshViews(true) },
  onExpand: (keys) => void layout.saveExpanded(keys)
})
const todo = new TodoMode(api, $, { onSelect: (key) => select(key, 'todo') })
// Workspace names for tasks and agents (orca-links.js): a copy's outcome goes to the footer.
const orcaLinks = new OrcaLinks({ say: (text) => { state.notice = text; footer() } })

/** The theme in use for Orca's current mode (theme-control.js); `state.art` is the theme's own art or null. */
function applyTheme() {
  themes.apply()
  Object.assign(state, { base: themes.base, theme: themes.theme, art: themes.art })
}

const graphKeep = (node) =>
  (!filter.appliesTo('graph') || filter.allows(node)) && (!selection.appliesTo('graph') || selection.isOn(node.key))

/** The status line and the vault-split warning (footer.js). */
function footer() {
  renderFooter($('status'), $('split'), {
    status: state.status, loadError: state.loadError, firstLoad: state.firstLoad, shown: view.graph.order - view.hidden.size,
    total: state.nodes.length, arranging: view.running(), notice: state.notice, compat: state.compat
  })
}

/**
 * Redraws whatever depends on the filter, the ticks or the theme. With `relayout`, a change in
 * what the graph shows arranges the shown notes again and fits them.
 */
function refreshViews(relayout = false) {
  if (view.applyFilter(graphKeep) && relayout && state.loaded) {
    state.fitNext = true
    view.startLayout(2500)
  }
  if (state.forest) tree.update({ forest: state.forest, selection, filter, theme: state.theme, art: state.art, project: state.orca.project, access: state.orca.workspace })
  todo.update({
    forest: state.forest, theme: state.theme, links: orcaLinks, status: state.status,
    keep: tickedKeep(selection, (n) => !filter.appliesTo('tree') || filter.allows(n))
  })
  if (!$('filter').hidden) renderFilter($('filter'), filter, cellCounts(state.nodes), state.theme, onFilter, state.art)
  if (!$('legend').hidden) renderLegend($('legend'))
  legend.update(state.theme, state.art)
  if (state.loaded) agentHint.update(state.nodes, state.forest, Boolean(state.theme?.highContrast))
  footer()
}

function onFilter() {
  void filter.save()
  refreshViews(true)
}

/** After a theme pick, edit, import or Orca theme change; `reapply` false: the theme was just applied (editor preview). */
function rethemeAll(reapply = true) {
  if (reapply) applyTheme()
  else Object.assign(state, { base: themes.base, theme: themes.theme, art: themes.art })
  refreshViews()
  if (!$('themes').hidden) drawThemes()
  if (reapply && state.noteKey) void openNote(state.noteKey)
}

const drawThemes = () => themes.draw($('themes'))

async function load(status, retries = 2) {
  if (state.loading) return state.loading
  state.loading = (async () => {
    try {
      const { nodes, edges } = await fetchAll(api, status)
      annotate(nodes, edges, state.orca.agents)
      Object.assign(state, { nodes, edges, ...linkIndex(nodes, edges), forest: new Forest(nodes) })
      selection.pinned = pinnedKeys(state.forest)  // Realm global always selected
      orcaLinks.update({ index: { byKey: state.byKey, links: state.links } })
      view.setAgents(nodes, state.orca.agents)
      const saved = state.firstLoad ? await layout.positions(state.status?.demo) : {}
      const { fresh, seeded } = view.load(nodes, edges, saved)
      if (state.firstLoad) state.fitNext = true
      Object.assign(state, { firstLoad: false, loadError: null, loaded: status.generated })
      refreshViews()
      // After refreshViews hid what the filter leaves out: the layout arranges only the shown notes.
      if (seeded) view.startLayout(6000, true)
      else if (fresh > 0) view.startLayout(1500)
      // Fit now, and again once the layout settles: on opening the panel and after Refresh. After
      // refreshViews, which hides what the filter and selection leave out: fit only the shown notes.
      if (state.fitNext) view.fit()
      if (state.fitNext && !view.running()) state.fitNext = false
      if (state.noteKey && state.byKey.has(state.noteKey)) void openNote(state.noteKey)
    } catch (error) {
      if (error?.code === 'conflict' && retries > 0) {
        state.loading = null
        const fresh = await api.plugin.request('tram.status', undefined, LONG)
        state.status = fresh
        return load(fresh, retries - 1)
      }
      state.loadError = error?.message ?? String(error)
      report(error, 'load')
      footer()
    } finally {
      state.loading = null
    }
  })()
  return state.loading
}

/** Leaving the demo (or entering it): the other graph's notes go before anything else shows. */
function dropGraph() {
  Object.assign(state, { nodes: [], edges: [], ...linkIndex([], []), forest: new Forest([]), loaded: null, firstLoad: true })
  selection.pinned = new Set()
  view.load([], [], {})
  select(null, 'graph')
  refreshViews()
}

function applyStatus(status) {
  if (status.phase !== 'loading' && Boolean(status.demo) !== Boolean(state.status?.demo) && state.nodes.length) dropGraph()
  if (status.phase !== 'loading') void selection.useScope(status.demo ? 'demo' : 'vault').then((swapped) => swapped && refreshViews(true))
  state.status = status
  renderDemoBadge($('demo'), status, (on) => void configure({ on }, 'tram.demo'))
  // The vault toggle (footer.js); a switch drops the split warning until the worker reads the new vault.
  renderVaultMode($('vault-mode'), status, (source, event) => switchVault(source, switchTrigger(event)))
  renderMessage($('message'), status, { retry: () => void refresh(), configure, demo: (on) => void configure({ on }, 'tram.demo') })
  footer()
}

/** A vault button or Undo: the notice (not after Undo), the switch shown at once, then the setting (the worker logs `trigger`). */
function switchVault(source, trigger, notice = true) {
  const status = state.status ?? {}
  if (notice) vaultNotice.show(status.mode ?? 'auto', source)
  applyStatus({ ...status, split: undefined, mode: source, phase: 'loading', message: 'Switching the vault' })
  if (!notice) $('vault-mode').querySelector('[aria-checked="true"]')?.focus()  // the Undo button is gone
  void configure({ source, trigger })
}

/** Saves settings (`tram.config`), or turns the demo on or off (`tram.demo`), then reads again. */
async function configure(values, request = 'tram.config') {
  await api.plugin.request(request, values).catch((e) => report(e, request))
  state.fitNext = true
  await refresh()
}

async function start() {
  const status = await api.plugin.request('tram.status', undefined, LONG).catch((e) => ({ phase: 'error', message: e.message }))
  applyStatus(status)
  if (status.phase === 'ready') await load(status)
}

async function refresh() {
  applyStatus({ ...(state.status ?? {}), phase: 'loading', message: '' })
  const status = await api.plugin.request('tram.refresh', undefined, LONG).catch((e) => ({ phase: 'error', message: e.message }))
  applyStatus(status)
  if (status.phase === 'ready') await load(status)
}

async function openNote(key) {
  state.noteKey = key
  const text = await api.plugin.request('tram.note', { key }).catch((e) => ({ key, node: state.byKey.get(key) ?? null, body: '', error: e.message }))
  if (state.noteKey !== key) return
  const view_ = { ...text, node: state.byKey.get(key) ?? text.node }
  renderNote($('note'), view_, state.links.get(key) ?? [], (target) => state.byBase.get(target) ?? null, state.theme, state.art, {
    close: () => select(null, 'note'),
    workspace: (node) => orcaLinks.workspaceChip(node),
    toolLease: state.status?.toolLease, tell: (text) => orcaLinks.tell(text),  // lease-hook.js
    focus: () => { view.select(key); view.reveal(key) }
  })
}

/** Selects a note everywhere: graph focus, tree row, note view. */
function select(key, from) {
  view.select(key)
  if (!key) {
    state.noteKey = null
    tree.selected = null
    tree.render()
    todo.reveal(null)
    renderEmptyNote($('note'))
    return
  }
  if (from !== 'graph') view.reveal(key)
  tree.reveal(key)
  todo.reveal(key)
  void openNote(key)
}

/** Context posts seen, so boot does not replace a newer one with the answer it asked for earlier. */
let contexts = 0

/** Orca's project or agent status changed. */
function onContext(ctx) {
  contexts++
  const before = state.orca.project?.id
  const noteNode = state.byKey.get(state.noteKey)
  const hadLink = JSON.stringify(orcaLinks.forNode(noteNode))
  state.orca = ctx
  orcaLinks.update({ ctx })
  if (noteNode && JSON.stringify(orcaLinks.forNode(noteNode)) !== hadLink) void openNote(state.noteKey)
  const changed = restageAgents(state.nodes, state.edges, ctx.agents)
  view.setAgents(state.nodes, ctx.agents)
  if (changed.length) view.restyle(changed)
  if (ctx.project && ctx.project.id !== before) {
    const set = selection.forProject(ctx.project.id)
    if (set && selection.applySet(set.name)) {
      state.notice = `selection “${set.name}” for ${ctx.project.name}`
      void selection.save()
    }
  }
  refreshViews(true)
}

function toggleDrawer(id, button, draw) {
  for (const [other, btn] of [['filter', 'filter-btn'], ['themes', 'theme-btn'], ['legend', 'legend-btn']]) {
    if (other === id) continue
    $(other).hidden = true
    $(btn).setAttribute('aria-expanded', 'false')
  }
  const drawer = $(id)
  drawer.hidden = !drawer.hidden
  $(button).setAttribute('aria-expanded', String(!drawer.hidden))
  if (!drawer.hidden) draw()
  requestAnimationFrame(() => view.resize())
}

function wireToolbar() {
  paintIcons()
  $('fit-btn').addEventListener('click', () => view.fit())
  $('refresh-btn').addEventListener('click', () => {
    state.fitNext = true
    void refresh()
  })
  $('layout-btn').addEventListener('click', () => (view.running() ? view.stopLayout() : view.startLayout(0)))
  $('legend-btn').addEventListener('click', () => toggleDrawer('legend', 'legend-btn', () => renderLegend($('legend'))))
  $('filter-btn').addEventListener('click', () =>
    toggleDrawer('filter', 'filter-btn', () => renderFilter($('filter'), filter, cellCounts(state.nodes), state.theme, onFilter, state.art)))
  $('theme-btn').addEventListener('click', () => toggleDrawer('themes', 'theme-btn', drawThemes))
  view.onLayoutChange = (running) => {
    setIcon($('layout-btn'), running ? 'pause' : 'play')
    $('layout-btn').title = running ? 'Pause layout' : 'Run layout'
    if (!running) void layout.savePositions(state.status?.demo, view.positions())
    // After a layout (also one a vault change started) while the user has not moved the camera.
    if (!running && (state.fitNext || view.autoFit)) {
      state.fitNext = false
      view.fit()
    }
    footer()
  }
}

function wireKeys() {
  $('note').addEventListener('click', (event) => {
    const link = event.target.closest('a[data-key]')
    if (!link) return
    event.preventDefault()
    select(link.dataset.key, 'note')
  })
  document.addEventListener('keydown', (event) => {
    const t = event.target
    if (t instanceof HTMLInputElement || t instanceof HTMLSelectElement || t?.closest?.('.tree, .todo')) return
    if (event.key === '/') {
      event.preventDefault()
      $('search').focus()
    } else if (event.key === 'f') view.fit()
    else if (event.key === '?') $('legend-btn').click()
    else if (event.key === 'Escape' && !legend.close()) select(null, 'graph')
  })
  view.watchSize($('stage'))
}

/** Shows the tree and the note side by side, or only one of them. */
function setTopMode(mode, save = true) {
  const top = $('top')
  for (const m of TOP_MODES) top.classList.toggle(`mode-${m.id}`, m.id === mode)
  $('top-mode').replaceChildren(iconRadios('Top pane', TOP_MODES, mode, (next) => setTopMode(next)))
  if (save) void api.storage.set(TOP_MODE_KEY, mode).catch(() => {})
}

function wireSplits() {
  const resize = () => view.resize()
  makeSplit({ parent: $('panes'), first: $('top'), gutter: $('gutter-y'), axis: 'y', name: 'top', initial: 0.45, storage: api.storage, onResize: resize })
  makeSplit({ parent: $('top'), first: $('tree-pane'), gutter: $('gutter-x'), axis: 'x', name: 'tree', initial: 0.55, storage: api.storage })
}

function wireHost() {
  prefs.attach({ view, themes, retheme: () => rethemeAll() })
  api.on('theme', () => rethemeAll())
  api.plugin.on('tram.status', applyStatus)
  api.plugin.on('tram.updated', (status) => {
    applyStatus(status)
    void load(status)
  })
  api.plugin.on('tram.context', onContext)
  api.plugin.on('tram.source', () => void resyncSource(api, () => state.status, applyStatus))
  // The worker stops when idle; asking now and then restarts it and catches changes made meanwhile.
  setInterval(async () => {
    const status = await api.plugin.request('tram.status', undefined, LONG).catch(() => null)
    // Compared with what is drawn, not the last status, so a failed load is retried.
    if (status?.phase === 'ready' && status.generated !== state.loaded) {
      applyStatus(status)
      void load(status)
    }
  }, 60_000)
}

// The browser harness (dev/mock-orca.js) inspects the panel through this; Orca never sets the flag.
if (window.__harness) window.__tram = { view, state, filter, selection, themes, prefs, layout }

addEventListener('error', (e) => report(e.error ?? e.message, 'error'))
addEventListener('unhandledrejection', (e) => report(e.reason, 'unhandled'))

async function boot() {
  await Promise.all([filter.load(), selection.load(), themes.load(), legend.load(), todo.load()])
  const expanded = await layout.expanded()
  if (Array.isArray(expanded)) tree.expanded = new Set(expanded)
  applyTheme()
  wireToolbar()
  wireSearch({ $, state, keep: graphKeep, select })
  wireKeys()
  wireSplits()
  const mode = await api.storage.get(TOP_MODE_KEY).catch(() => null)
  setTopMode(TOP_MODES.some((m) => m.id === mode) ? mode : 'both', false)
  wireHost()
  renderEmptyNote($('note'))
  tree.render()  // "Reading the vault…" in the tree and the footer until the first read is in
  footer()
  state.compat = compatNotice(await api.plugin.request('tram.compat').catch(() => null))
  const ctx = await api.plugin.request('tram.context').catch(() => null)
  if (ctx) state.orca = { ...ctx, project: null }
  const seen = contexts
  await start()
  if (ctx && contexts === seen) onContext(ctx)  // a post during start is newer (e.g. the project the worker found meanwhile)
}

void boot()
