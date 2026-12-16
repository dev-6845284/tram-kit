// The sigma.js view: one graphology graph, styled from node attributes the panel sets. Display
// state (hidden, focus, fades) lives in this object and is read by the style functions: sigma 4
// throws when bulk attribute updates reach edges it has not indexed yet.
import { Graph, Sigma } from '../vendor/graph-libs.js'
import { ICONS } from '../vendor/icons.js'
import { drawnShape } from './art.js'
import { fitView } from './fit.js'
import { resizeFitter } from './resize-fit.js'
import { foldedEdges } from './fold.js'
import { relabelOnResize, setLabelSize, updateLabels } from './labels.js'
import { near, radialSeed } from './layout.js'
import { Motion } from './motion.js'
import { Pulse } from './pulse.js'
import { Settle } from './settle.js'
import { workingAgents } from './stages.js'
import { colorKey, edgeLook, iconFor, KINDS, mix, nodeSize } from './style.js'
import { preload } from './textures.js'
import { viewOptions } from './view-options.js'

const LABEL_MAX = 42
const shortLabel = (title) => (title.length > LABEL_MAX ? `${title.slice(0, LABEL_MAX - 1)}…` : title)
const AGENTS = new Set(['session', 'sub'])
const LABEL_MS = 150

export const edgeKey = (e) => `${e.source}>${e.target}>${e.type}`

export class GraphView {
  constructor(container, { onSelect, onHover, reducedMotion, textures }) {
    this.textures = textures
    this.graph = new Graph({ multi: true, type: 'directed', allowSelfLoops: false })
    this.theme = null
    this.art = null
    this.selected = null
    this.hovered = null
    this.keep = () => true
    this.hidden = new Set()
    // Export edges left out of the drawing and the layout (fold.js): subtasks' wave links.
    this.folded = new Set()
    this.near = new Set()
    this.center = null
    // The legend's hovered entry: { node(node), edge(edge) } picks what stays lit (legend.js).
    this.spot = null
    this.layout = null
    this.onLayoutChange = () => {}
    this.sizeScale = 1
    this.edgeScale = 1
    this.labelPos = new Map()
    // The keys whose label fits (labels.js; null until first placed) and their cut titles.
    this.labelShown = null
    this.labelText = new Map()
    // The stage size they were placed for ('<width>x<height>'): a new size places them again (labels.js).
    this.labelStage = ''
    this.labelTimer = null
    this.reducedMotion = reducedMotion
    this.motion = new Motion(() => this.sigma.refresh(), reducedMotion)
    this.sigma = new Sigma(this.graph, container, this.options())
    this.sigma.on('clickNode', ({ node }) => onSelect(node))
    this.sigma.on('clickStage', () => onSelect(null))
    this.sigma.on('enterNode', ({ node }) => { this.hovered = node; this.refocus(); onHover?.(node) })
    this.sigma.on('leaveNode', () => { this.hovered = null; this.refocus(); onHover?.(null) })
    // The graph follows the stage size (fits again) until the user zooms, pans or clicks in it.
    this.autoFit = true
    const manual = () => { this.autoFit = false }
    for (const name of ['mousedown', 'wheel']) this.sigma.getMouseCaptor().on(name, manual)
    this.sigma.getTouchCaptor().on('touchdown', manual)
    this.sigma.getCamera().on('updated', () => this.scheduleLabels())
    relabelOnResize(this)
    this.agents = { nodes: [], orca: {} }
    this.pulse = new Pulse(this, container, () => workingAgents(this.agents.nodes, this.agents.orca))
  }

  /** Motion turned off or on (the Motion setting or the system's preference): transitions, the pulse, camera moves. */
  setReducedMotion(reduced) {
    this.reducedMotion = reduced
    this.motion.reduced = reduced
    this.pulse.wake()
  }

  /** The graph's label size in CSS px (the Text size setting): labels are measured and placed again. */
  setLabelSize(px) {
    if (setLabelSize(px)) updateLabels(this)
  }

  /** The snapshot's nodes and Orca's agent status: agents working now pulse (pulse.js). */
  setAgents(nodes, orca) {
    this.agents = { nodes, orca: orca ?? {} }
    this.pulse.update()
  }

  /** Something moved: redraws the agents' pulse, places the labels again soon (at most every LABEL_MS). */
  scheduleLabels() {
    this.pulse?.wake()
    if (this.labelTimer) return
    this.labelTimer = setTimeout(() => { this.labelTimer = null; updateLabels(this) }, LABEL_MS)
  }

  /** The cut title, the whole one for the hovered or selected node. */
  labelOf(a) {
    if (!this.labelShown) return a.label
    return a.node.key === this.center ? a.node.title || a.label : this.labelText.get(a.node.key) ?? a.label
  }

  labelShows(a) {
    if (this.dimNode(a)) return 'hidden'
    if (this.near.has(a.node.key)) return 'visible'
    return this.labelShown ? (this.labelShown.has(a.node.key) ? 'visible' : 'hidden') : 'auto'
  }

  nodeColor(a) {
    if (this.dimNode(a)) return this.theme.dim
    // Full-art themes: the drawing is the node; the shape stays for clicks only.
    if (this.art?.full && this.artOf(a)) return 'transparent'
    const base = this.theme[colorKey(a.node)] ?? this.theme.text
    const f = this.motion.fade(a.node.key)
    return f < 1 ? mix(base, this.theme.background, f) : base
  }

  edgeColor(a) {
    if (this.touches(a)) return this.theme.text
    if (this.center || (this.spot && !this.spot.edge(a.edge))) return this.theme.dim
    const base = edgeLook(a.edge, this.theme).color
    const f = Math.min(this.motion.fade(edgeKey(a.edge)), this.motion.fade(a.edge.source), this.motion.fade(a.edge.target))
    return f < 1 ? mix(base, this.theme.background, f) : base
  }

  options() {
    return viewOptions(this)
  }

  /** The node's drawn shape: its kind's, or the full-art box (art.js drawnShape). */
  shapeOf(a) {
    return drawnShape(a.shape ?? 'circle', Boolean(this.art?.full), Boolean(this.artOf(a)))
  }

  /** The theme art of a node in the graph, or '' (built-in glyph); dimmed nodes keep the plain look. */
  artOf(a) {
    if (!this.art?.any || this.dimNode(a)) return ''
    return this.art.graphUrl(a.node)
  }

  dimNode(a) {
    if (this.center !== null) return !this.near.has(a.node.key)
    return this.spot !== null && !this.spot.node(a.node)
  }

  /** Lights only what `spot` picks (a legend entry under the mouse); null lights all again. */
  spotlight(spot) {
    this.spot = spot
    this.sigma.refresh()
    this.pulse?.wake()
  }

  touches(a) {
    return this.center !== null && (a.edge.source === this.center || a.edge.target === this.center)
  }

  /** The palette (themes.js) and the theme's art (art.js, or null): the art is loaded into the texture first. */
  async setTheme(theme, art = null) {
    const turn = (this.themeTurn = (this.themeTurn ?? 0) + 1)
    this.theme = theme
    const ready = !art?.any || !this.textures ? null : preload(this.textures, art.allGraphUrls(), 400)
    if (ready) {
      this.art = this.art?.theme === art.theme ? this.art : null  // the built-in look until the art is in the texture
      this.sigma.refresh()
      await ready
      if (turn !== this.themeTurn) return
    }
    this.art = art
    this.sigma.refresh()
    this.pulse?.wake()
  }

  nodeAttributes(node, position) {
    const kind = KINDS[node.kind] ?? KINDS.fact
    return { node, x: position[0], y: position[1], label: shortLabel(node.title || node.key), size: nodeSize(node), shape: kind.shape, image: iconFor(node, ICONS) }
  }

  /** Where every node of `nodes` starts: kept, saved, seeded, or next to its tree parent. */
  placements(nodes, saved) {
    const old = new Map()
    this.graph.forEachNode((key, a) => old.set(key, [a.x, a.y]))
    const seed = old.size || Object.keys(saved).length ? null : radialSeed(nodes)
    const at = new Map()
    for (const node of nodes) {
      const known = old.get(node.key) ?? saved[node.key] ?? seed?.[node.key]
      if (known) at.set(node.key, known)
    }
    const fresh = []
    for (const node of nodes) {
      if (at.has(node.key)) continue
      at.set(node.key, near(at.get(node.tree_parent) ?? [0, 0], fresh.length))
      fresh.push(node.key)
    }
    return { old, at, fresh, seeded: Boolean(seed) }
  }

  /** Work target of each agent in `edges`. */
  static workOf(edges) {
    return new Map(edges.filter((e) => e.type === 'task').map((e) => [e.source, e.target]))
  }

  /**
   * Replaces the graph with `nodes`/`edges`. Nodes and edges that appear fade in, ones that go
   * fade out, and an agent that changed task glides next to its new one.
   */
  load(nodes, edges, saved = {}) {
    const prevWork = GraphView.workOf(this.graph.mapEdges((k, a) => a.edge))
    const prevEdges = new Set(this.graph.mapEdges((k, a) => edgeKey(a.edge)))
    const { old, at, fresh, seeded } = this.placements(nodes, saved)
    const work = GraphView.workOf(edges)
    const moved = []
    for (const node of nodes) {
      if (!AGENTS.has(node.kind) || !old.has(node.key) || prevWork.get(node.key) === work.get(node.key)) continue
      const target = at.get(work.get(node.key) ?? node.tree_parent)
      if (target) moved.push([node.key, old.get(node.key), near(target, 3)])
    }
    const graph = new Graph({ multi: true, type: 'directed', allowSelfLoops: false })
    for (const node of nodes) graph.addNode(node.key, this.nodeAttributes(node, at.get(node.key)))
    const keys = new Set(nodes.map((n) => n.key))
    const leaving = this.carryLeaving(graph, keys)
    const added = []
    for (const edge of edges) {
      if (!graph.hasNode(edge.source) || !graph.hasNode(edge.target) || edge.source === edge.target) continue
      const key = edgeKey(edge)
      if (graph.hasEdge(key)) continue
      graph.addEdgeWithKey(key, edge.source, edge.target, { edge })
      if (old.size && !prevEdges.has(key)) added.push(key)
    }
    this.stopLayout(false)
    this.motion.clear()
    this.graph = graph
    this.sigma.setGraph(graph)
    if (this.selected && !graph.hasNode(this.selected)) this.selected = null
    this.applyFilter(this.keep)
    if (old.size) this.animate(fresh, added, leaving, moved)
    return { fresh: fresh.length, seeded }
  }

  /** Copies nodes that are gone into `graph` (with their edges to staying nodes) so they can fade out. */
  carryLeaving(graph, keys) {
    if (this.reducedMotion) return []
    const leaving = []
    this.graph.forEachNode((key, a) => {
      if (keys.has(key)) return
      graph.addNode(key, { ...a })
      leaving.push(key)
    })
    this.graph.forEachEdge((key, a, s, t) => {
      if ((leaving.includes(s) || leaving.includes(t)) && graph.hasNode(s) && graph.hasNode(t) && !graph.hasEdge(key)) {
        graph.addEdgeWithKey(key, s, t, { ...a })
      }
    })
    return leaving
  }

  animate(fresh, added, leaving, moved) {
    this.motion.fadeKeys([...fresh, ...added], 1)
    this.motion.fadeKeys(leaving, 0, () => {
      for (const key of leaving) if (this.graph.hasNode(key)) this.graph.dropNode(key)
      for (const key of leaving) this.motion.fades.delete(key)
      this.refold()
      this.sigma.refresh()
    })
    for (const [key, from, to] of moved) this.motion.move(this.graph, key, from, to)
  }

  /** Hides the nodes `keep` rejects; true when the hidden set changed. */
  applyFilter(keep) {
    const before = this.hidden
    this.keep = keep
    this.hidden = new Set()
    this.graph.forEachNode((key, a) => {
      if (!keep(a.node)) this.hidden.add(key)
    })
    this.refold()
    this.refocus()
    this.scheduleLabels()
    return before.size !== this.hidden.size || [...this.hidden].some((key) => !before.has(key))
  }

  /** Which edges to leave out for the nodes shown now (fold.js). */
  refold() {
    this.folded = foldedEdges(this.graph.mapEdges((k, a) => a.edge), (key) => this.graph.hasNode(key) && !this.hidden.has(key))
  }

  /** Whether `edge` is drawn: both ends shown and not folded away. */
  edgeShown(edge) {
    return !this.hidden.has(edge.source) && !this.hidden.has(edge.target) && !this.folded.has(edge)
  }

  /** Redraws glyphs after stages changed without a new snapshot (agent status). */
  restyle(keys) {
    for (const key of keys) if (this.graph.hasNode(key)) this.graph.setNodeAttribute(key, 'image', iconFor(this.graph.getNodeAttribute(key, 'node'), ICONS))
    this.applyFilter(this.keep)
  }

  select(key) {
    this.selected = key && this.graph.hasNode(key) ? key : null
    this.refocus()
  }

  /** Dims everything but the hovered or selected node and its neighbours. */
  refocus() {
    const center = this.hovered ?? this.selected
    this.center = center && this.graph.hasNode(center) && !this.hidden.has(center) ? center : null
    this.near = new Set()
    if (this.center) {
      this.near.add(this.center)
      this.graph.forEachEdge(this.center, (k, a, s, t) => { if (!this.folded.has(a.edge)) this.near.add(s).add(t) })
    }
    this.sigma.refresh()
    this.pulse?.wake()
  }

  /** Moves the camera to `key`, zooming in when far out. */
  reveal(key) {
    const data = this.sigma.getNodeDisplayData(key)
    if (!data || this.hidden.has(key)) return
    const camera = this.sigma.getCamera()
    const ratio = Math.min(camera.getState().ratio, 0.2)
    this.autoFit = false
    camera.animate({ x: data.x, y: data.y, ratio }, { duration: this.reducedMotion ? 0 : 450 })
  }

  /** Zooms to the shown nodes (see fit.js); the graph follows the stage size again until the user moves it. */
  fit(options) {
    this.autoFit = true
    fitView(this, options)
  }

  /**
   * Keeps the canvas in step with `stage`. Fits again when it first gets a real size (a panel that
   * opened hidden) and, until the user moves the camera, after every size change: at once, before
   * the new size is painted; a stream of sizes (a drag) once more when it pauses (resize-fit.js).
   */
  watchSize(stage) {
    let empty = true
    const onResize = resizeFitter(() => this.fit({ instant: true }), () => this.fit())
    new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      const wasEmpty = empty
      empty = width <= 1 || height <= 1
      if (empty) return
      this.resize()
      if (!this.graph.order || !(wasEmpty || this.autoFit)) return
      onResize()
    }).observe(stage)
  }

  /** After the stage changed size: sigma's resize() clears the canvas without drawing again. */
  resize() {
    this.sigma.resize()
    this.sigma.refresh()
    this.scheduleLabels()
  }

  positions() {
    const out = {}
    this.graph.forEachNode((key, a) => {
      out[key] = [Math.round(a.x * 10) / 10, Math.round(a.y * 10) / 10]
    })
    return out
  }

  running() {
    return Boolean(this.layout?.running)
  }

  /** Arranges the shown nodes for at most `ms` milliseconds (0 = until still or stopped): see settle.js. */
  startLayout(ms = 4000, jump = false) {
    this.stopLayout(false)
    const layout = new Settle(this, ms, () => this.stopLayout(), jump)
    if (!layout.running) return
    this.layout = layout
    this.onLayoutChange(true)
  }

  stopLayout(notify = true) {
    if (!this.layout) return
    this.layout.stop()
    this.layout = null
    if (notify) this.onLayoutChange(false)
  }

  kill() {
    clearTimeout(this.labelTimer)
    this.pulse.kill()
    this.stopLayout(false)
    this.motion.clear()
    this.sigma.kill()
  }
}
