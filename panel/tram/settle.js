// One ForceAtlas2 run over the shown nodes, drawn calmly. The worker's raw iterations swing and
// arrive once per frame (the supervisor asks for the next one when the main thread has taken the
// last), so drawing each one made the graph wiggle, and every hitch of a busy main thread (the
// Orca panel shares it with the app) became a visible jump. Instead: a short synchronous pre-run
// takes the big moves off screen, the worker's positions are read at most SAMPLE_MS apart, the
// screen eases toward the last sample at most every FRAME_MS, and the run ends once the samples
// stop moving. A graph past LABELLED nodes then gets a short synchronous pass that keeps node
// circles apart (strong gravity piles hubs up), eased in too. With reduced motion nothing moves on
// screen until the run is over.
import { FA2LayoutSupervisor, forceAtlas2, Graph } from '../vendor/graph-libs.js'
import { easeShare, edgeWeight, forceSettings, LABELLED, meanShift } from './layout.js'

/** Synchronous ForceAtlas2 before anything is drawn, at most this long (ms)... */
const PRESETTLE_MS = 150
/** ...in chunks of this many iterations. */
const CHUNK = 25
/** Worker positions are read at most this often (ms): 10 a second. */
const SAMPLE_MS = 100
/** The screen follows them at most this often (ms)... */
const FRAME_MS = 33
/** ...easing with this time constant (ms). */
const EASE_MS = 140
/** Samples that move nodes less than this share of the layout's size, on average... */
const STILL = 0.0015
/** ...this many times in a row end the run. */
const STILL_SAMPLES = 3
/** Iterations of the pass that keeps circles apart (ForceAtlas2's adjustSizes: it crawls, so it does not run in the worker)... */
const APART = 400
/** ...on graphs up to this size (larger ones draw nodes too small to pile up). */
const APART_MAX = 400
/** How long the last positions ease in before the run reports done (ms). */
const LAND_MS = 500

/**
 * The shown nodes and the drawn edges between them (hidden ones would push the shown apart; folded
 * ones, fold.js, would pull subtasks to their wave), weighted for their count: past LABELLED nodes
 * tree links pull notes to their core (edgeWeight).
 */
function shownGraph(view) {
  const shown = new Graph({ multi: true, type: 'directed', allowSelfLoops: false })
  view.graph.forEachNode((key, a) => { if (!view.hidden.has(key)) shown.addNode(key, { x: a.x, y: a.y, size: a.size }) })
  const clustered = shown.order > LABELLED
  view.graph.forEachEdge((key, a, source, target) => {
    if (shown.hasNode(source) && shown.hasNode(target) && !view.folded.has(a.edge)) shown.addEdgeWithKey(key, source, target, { weight: edgeWeight(a.edge, clustered) })
  })
  return shown
}

const positionsOf = (graph) => {
  const out = {}
  graph.forEachNode((key, a) => { out[key] = [a.x, a.y] })
  return out
}

export class Settle {
  /**
   * Starts a run over `view`'s shown nodes for at most `ms` (0 = until still); `done()` when it is
   * over. `jump`: show the pre-run's result at once (a fresh seed), else ease into it too.
   */
  constructor(view, ms, done, jump = false) {
    this.view = view
    this.done = done
    this.graph = shownGraph(view)
    this.running = this.graph.order >= 2
    if (!this.running) return
    this.settings = forceSettings(this.graph.order)
    const end = performance.now() + PRESETTLE_MS
    while (performance.now() < end) forceAtlas2.assign(this.graph, { iterations: CHUNK, settings: this.settings, getEdgeWeight: 'weight' })
    this.target = positionsOf(this.graph)
    if (jump && !view.reducedMotion) this.apply(this.target, 1)
    this.supervisor = new FA2LayoutSupervisor(this.graph, { settings: this.settings, getEdgeWeight: 'weight' })
    this.supervisor.start()
    this.still = 0
    this.landing = null
    this.drawn = performance.now()
    this.sampler = setInterval(() => this.sample(), SAMPLE_MS)
    this.frame = requestAnimationFrame((now) => this.tick(now))
    this.timer = ms ? setTimeout(() => this.land(), ms) : null
  }

  sample() {
    const next = positionsOf(this.graph)
    this.still = meanShift(this.target, next) < STILL ? this.still + 1 : 0
    this.target = next
    if (this.still >= STILL_SAMPLES) this.land()
  }

  /** The worker is done: keep circles apart, then ease into the final picture. */
  land() {
    if (this.landing !== null) return
    this.halt()
    const order = this.graph.order
    if (order > LABELLED && order <= APART_MAX) {
      forceAtlas2.assign(this.graph, { iterations: APART, settings: { ...this.settings, adjustSizes: true }, getEdgeWeight: 'weight' })
    }
    this.target = positionsOf(this.graph)
    this.landing = performance.now()
    if (this.view.reducedMotion) this.done()
    else this.frame = requestAnimationFrame((now) => this.tick(now))
  }

  tick(now) {
    if (this.landing !== null && now - this.landing > LAND_MS) return this.done()
    this.frame = requestAnimationFrame((t) => this.tick(t))
    if (this.view.reducedMotion || now - this.drawn < FRAME_MS) return
    this.apply(this.target, easeShare(now - this.drawn, EASE_MS))
    this.drawn = now
  }

  /** Moves the view's nodes the `share` of the way to `target`. */
  apply(target, share) {
    const graph = this.view.graph
    for (const [key, [x, y]] of Object.entries(target)) {
      if (!graph.hasNode(key)) continue
      const a = graph.getNodeAttributes(key)
      graph.mergeNodeAttributes(key, { x: a.x + (x - a.x) * share, y: a.y + (y - a.y) * share })
    }
    this.view.scheduleLabels()
  }

  halt() {
    clearTimeout(this.timer)
    clearInterval(this.sampler)
    cancelAnimationFrame(this.frame)
    this.supervisor?.kill()
    this.supervisor = null
  }

  /** Ends the run and puts every node where the layout has it now (done, or stopped by the user). */
  stop() {
    if (!this.running) return
    this.running = false
    this.halt()
    this.apply(this.landing === null ? positionsOf(this.graph) : this.target, 1)
  }
}
