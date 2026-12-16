// Fitting the graph view to its stage. Node sizes are in layout units (sigma 4's default), so a
// graph of a few notes (a small layout) drew each node hundreds of pixels wide: a fit also caps
// the size of the largest node on screen, keeps neighbours apart and, on a small graph, leaves room
// for the labels. A large vault is far below the cap and keeps its sizes. Agents then move clear of
// the nodes they sit on, measured in drawn size (agent-space.js). Which labels show and on
// which side: labels.js, the same rule for every graph size.
import { labelWidth, shortTitle, updateLabels } from './labels.js'
import { fitFrame, LABELLED } from './layout.js'
import { AGENT_KINDS, spaceAgents } from './agent-space.js'

export { LABELLED }

/** After a fit the largest node is at most this radius on screen (CSS px); zooming in grows it. */
export const MAX_FIT_PX = 16
/** ...and at least this one, however close two nodes are. */
const MIN_FIT_PX = 6
/** Free space kept around the graph after a fit, in CSS px. */
const FIT_PAD = 24
/** Room for one label is capped: on a narrow stage a long one goes to another side, not the graph squeezed. */
const LABEL_SHARE = 0.3
/** Two neighbours' radii together take at most this share of the distance between them. */
const SPACING = 0.6

/** Passes of moving agents clear of other nodes (agent-space.js) and fitting again. */
const SPACE_PASSES = 3

/**
 * Zooms `view` (a GraphView) to its shown nodes, measured on screen so a wide or tall stage is filled.
 * `instant`: no camera animation or agent glide, and the labels placed at once, so the frame drawn
 * next is already fitted (a stage that just changed size, resize-fit.js).
 */
export function fitView(view, { instant = false } = {}) {
  const s = view.sigma
  const { width, height } = s.getDimensions()
  if (!width || !height) return  // hidden: GraphView.watchSize fits once the stage has a size
  // The layout may have moved nodes since the last frame: measure the current positions.
  s.refresh()
  if (!shownPoints(view).length) {
    // A panel loaded while hidden may have no display data yet: fit after the next frame.
    if (view.graph.order > view.hidden.size) s.once('afterRender', () => fitView(view, { instant }))
    return
  }
  const from = new Map()
  let plan = framePlan(view, width, height)
  for (let pass = 0; pass < SPACE_PASSES && !view.running?.(); pass++) {
    const moves = spaceAgents(spaceNodes(view, plan))
    if (!moves.size) break
    for (const [key, at] of moves) {
      const a = view.graph.getNodeAttributes(key)
      if (!from.has(key)) from.set(key, [a.x, a.y])
      view.graph.mergeNodeAttributes(key, toGraph(s, plan, at, width, height))
    }
    s.refresh()
    plan = framePlan(view, width, height)
  }
  view.sizeScale = plan.scale
  view.edgeScale = edgeScale(plan.perUnit)
  // The labels follow the camera (labels.js): they are placed again once it has moved.
  s.refresh()
  const target = { ...s.viewportToFramedGraph({ x: plan.frame.x, y: plan.frame.y }), ratio: plan.ratio, angle: 0 }
  if (instant) {
    // Duration 0 sets the camera now (and stops a fit still gliding); the frame is drawn at once.
    s.getCamera().animate(target, { duration: 0 })
    updateLabels(view)
    return
  }
  glide(view, from)
  s.getCamera().animate(target, { duration: view.reducedMotion ? 0 : 350 })
  view.scheduleLabels?.()
}

/** Where a fit puts the camera and how large it draws nodes: { frame, ratio, k, scale, screen, perUnit }. */
function framePlan(view, width, height) {
  const s = view.sigma
  const now = s.getCamera().getState().ratio
  const points = shownPoints(view)
  const frame = fitFrame(points, width, height, FIT_PAD)
  const ratio = Math.min(4, Math.max(0.04, now / frame.k))
  const k = now / ratio
  const screen = points.map((p) => ({ ...p, x: width / 2 + k * (p.x - frame.x), y: height / 2 + k * (p.y - frame.y) }))
  const perUnit = s.scaleSize(1) * Math.sqrt(now / ratio)
  return { frame, ratio, k, screen, perUnit, scale: sizeScale(screen, perUnit) }
}

/** The shown nodes as agent-space.js takes them: screen px after the fit, drawn radii (theme size included). */
function spaceNodes(view, plan) {
  const work = new Map()
  view.graph.forEachEdge((key, a) => { if (a.edge.type === 'task') work.set(a.edge.source, a.edge.target) })
  const drawn = plan.scale * (view.theme?.nodeSize ?? 1) * plan.perUnit
  return plan.screen.map((p) => {
    const node = view.graph.getNodeAttribute(p.key, 'node')
    const agent = AGENT_KINDS.has(node?.kind)
    return { key: p.key, x: p.x, y: p.y, r: p.size * drawn, agent, anchor: agent ? work.get(p.key) ?? node.tree_parent : null }
  })
}

/** Graph coordinates { x, y } of `at` ([x, y], screen px after the fit `plan`). */
function toGraph(s, plan, [x, y], width, height) {
  const now = { x: plan.frame.x + (x - width / 2) / plan.k, y: plan.frame.y + (y - height / 2) / plan.k }
  const g = s.viewportToGraph(now)
  return { x: g.x, y: g.y }
}

/** Eases the nodes in `from` (key → [x, y] before spacing) from there to where they are now. */
function glide(view, from) {
  if (view.reducedMotion || !view.motion) return
  for (const [key, start] of from) {
    const a = view.graph.getNodeAttributes(key)
    const end = [a.x, a.y]
    view.graph.mergeNodeAttributes(key, { x: start[0], y: start[1] })
    view.motion.move(view.graph, key, start, end)
  }
}

/** Shown nodes as { key, x, y, size, w }: screen px now, layout size and the room its label takes in a fit. */
export function shownPoints(view) {
  const shown = view.graph.filterNodes((key) => !view.hidden.has(key))
  const labelled = shown.length <= LABELLED
  const most = view.sigma.getDimensions().width * LABEL_SHARE
  return shown.flatMap((key) => {
    const d = view.sigma.getNodeDisplayData(key)
    if (!d) return []
    const p = view.sigma.framedGraphToViewport(d)
    const label = labelled ? labelWidth(shortTitle(view.graph.getNodeAttribute(key, 'label'))) : 0
    return [{ key, x: p.x, y: p.y, size: view.graph.getNodeAttribute(key, 'size') ?? 0, w: Math.min(most, label + MAX_FIT_PX) }]
  })
}

/**
 * The factor for edge sizes after a fit with `perUnit` px per size unit. Edge sizes are in layout
 * units too (sigma 4's default), so on a small graph (tens of px per unit) a 0.9 line was drawn
 * about 20 px wide. Times this factor a style's edge size is drawn as if one unit were one pixel,
 * the same width on any graph; zooming in still widens lines as it grows nodes.
 */
export function edgeScale(perUnit) {
  return perUnit > 0 ? 1 / perUnit : 1
}

/**
 * The size factor for `screen` nodes (px after the fit, `perUnit` px per size unit): the largest
 * at most MAX_FIT_PX, and on a small graph no two closer than their radii / SPACING.
 */
export function sizeScale(screen, perUnit) {
  const max = Math.max(0, ...screen.map((p) => p.size))
  if (!(max > 0 && perUnit > 0)) return 1
  let scale = Math.min(1, MAX_FIT_PX / (max * perUnit))
  if (screen.length <= LABELLED) {
    for (let i = 0; i < screen.length; i++) {
      for (let j = i + 1; j < screen.length; j++) {
        const [a, b] = [screen[i], screen[j]]
        const room = SPACING * Math.hypot(a.x - b.x, a.y - b.y)
        scale = Math.min(scale, room / ((a.size + b.size) * perUnit))
      }
    }
  }
  return Math.max(scale, Math.min(1, MIN_FIT_PX / (max * perUnit)))
}
