// Seed positions for the force layout: a radial tree over `tree_parent`, roots spread around a
// circle by subtree size. Deterministic, so the same snapshot starts from the same picture.

const RING = 60

/** Up to this many shown nodes, a fit leaves room for every label (fit.js) and the layout keeps 0.5.3's settings. */
export const LABELLED = 40

/**
 * Strong gravity for every graph size. ForceAtlas2's inferred 0.05 let hubs with many notes (realm,
 * memory core, project) push each other far apart along the weak links between them: the fit then
 * shrank each cluster to a dot. Gravity 1 (0.5.3) kept them close but squeezed a graph past
 * LABELLED nodes into one disc where memory and task clusters mixed; 0.3 there leaves gaps between
 * the clusters and still fits them readably (0.5.7, measured on live exports of 70–123 shown notes).
 */
export const GRAVITY = 1
export const CLUSTER_GRAVITY = 0.3

/** ForceAtlas2 settings for a layout over `order` shown nodes (edge weights: edgeWeight). */
export function forceSettings(order) {
  const gravity = order > LABELLED ? CLUSTER_GRAVITY : GRAVITY
  return { strongGravityMode: true, gravity, scalingRatio: 10, slowDown: 6, barnesHutOptimize: order > 400, edgeWeightInfluence: 1 }
}

/**
 * ForceAtlas2 edge weights: an agent's work link pulls hard, its other links barely; a wave keeps
 * close to its project and the wave before it, and tasks to their wave, so waves do not drift apart.
 */
const STRONG = { task: 8, parent: 30 }
/**
 * Up to LABELLED nodes: 0.5.3's weights, and a subtask keeps to its parent task as a task to its
 * wave (0.6.1: the graph drops a subtask's own wave link while its parent task is shown, fold.js).
 */
const SMALL = { projectId: 2, parentId: 2 }
/** Past it: a note's link to its tree parent pulls it to its core, cross-links (dependencies, covers, supersedes...) barely. */
const TREE_WEIGHT = 4
const CROSS_WEIGHT = 0.5

/** The weight of `edge` (export edge, annotated) in a layout; `clustered`: past LABELLED shown nodes. */
export function edgeWeight(edge, clustered) {
  if (edge.agentLoose) return 0.1
  if (STRONG[edge.type]) return STRONG[edge.type]
  if (!clustered) return SMALL[edge.type] ?? 1
  return edge.tree ? TREE_WEIGHT : CROSS_WEIGHT
}

/** Positions { key: [x, y] } for `nodes` (objects with key and tree_parent). */
export function radialSeed(nodes) {
  const byKey = new Map(nodes.map((n) => [n.key, n]))
  const kids = new Map()
  const roots = []
  for (const node of nodes) {
    const parent = node.tree_parent && byKey.has(node.tree_parent) ? node.tree_parent : null
    if (!parent) roots.push(node.key)
    else if (kids.has(parent)) kids.get(parent).push(node.key)
    else kids.set(parent, [node.key])
  }
  const weight = new Map()
  const weigh = (key, seen) => {
    if (weight.has(key)) return weight.get(key)
    if (seen.has(key)) return 1
    seen.add(key)
    const w = 1 + (kids.get(key) ?? []).reduce((sum, k) => sum + weigh(k, seen), 0)
    weight.set(key, w)
    return w
  }
  const total = roots.reduce((sum, k) => sum + weigh(k, new Set()), 0) || 1
  const out = {}
  const place = (key, depth, from, to, seen) => {
    if (seen.has(key)) return
    seen.add(key)
    const angle = (from + to) / 2
    const radius = depth * RING + (roots.length > 1 ? RING : 0)
    out[key] = [Math.cos(angle) * radius, Math.sin(angle) * radius]
    const children = kids.get(key) ?? []
    const sum = children.reduce((s, k) => s + weight.get(k), 0) || 1
    let at = from
    for (const child of children) {
      const span = ((to - from) * weight.get(child)) / sum
      place(child, depth + 1, at, at + span, seen)
      at += span
    }
  }
  let at = 0
  const seen = new Set()
  for (const root of roots) {
    const span = (2 * Math.PI * weigh(root, new Set())) / total
    place(root, 0, at, at + span, seen)
    at += span
  }
  return out
}

/**
 * How far nodes moved between two layout samples ({ key: [x, y] }), on average, as a share of the
 * size of the `next` layout: near 0 once ForceAtlas2 has settled.
 */
export function meanShift(prev, next) {
  const keys = Object.keys(next).filter((k) => prev[k])
  if (!keys.length) return 0
  const xs = keys.map((k) => next[k][0])
  const ys = keys.map((k) => next[k][1])
  const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) || 1
  const moved = keys.reduce((sum, k) => sum + Math.hypot(next[k][0] - prev[k][0], next[k][1] - prev[k][1]), 0)
  return moved / keys.length / size
}

/** The share of the way to its target a node eases in `dt` ms, with time constant `tau` ms. */
export const easeShare = (dt, tau) => 1 - Math.exp(-Math.max(0, dt) / tau)

/** A spot near `anchor` for a node that arrives after the layout ran. */
export function near(anchor, index) {
  const angle = index * 2.399963
  const r = 20 + (index % 7) * 6
  return [anchor[0] + Math.cos(angle) * r, anchor[1] + Math.sin(angle) * r]
}

/**
 * How to zoom so that `points` ({ x, y, w }: screen px now, w = label width to the right) fit in
 * a `width` × `height` stage with `pad` px on each side. Zooming by k scales distances from the
 * stage centre but not label widths, so the widest span is found by bisection on k. Returns the
 * zoom factor k (> 1 zooms in) and the screen point (px now) that should become the centre.
 */
export function fitFrame(points, width, height, pad) {
  const cx = width / 2
  const cy = height / 2
  const room = [Math.max(1, width - 2 * pad), Math.max(1, height - 2 * pad)]
  const spanX = (k) => Math.max(...points.map((p) => k * (p.x - cx) + p.w)) - Math.min(...points.map((p) => k * (p.x - cx)))
  const spanY = (k) => k * (Math.max(...points.map((p) => p.y)) - Math.min(...points.map((p) => p.y)))
  const fits = (k) => spanX(k) <= room[0] && spanY(k) <= room[1]
  let lo = 0
  let hi = 64
  if (fits(hi)) lo = hi
  for (let i = 0; i < 40 && lo !== hi; i++) {
    const mid = (lo + hi) / 2
    if (fits(mid)) lo = mid
    else hi = mid
  }
  const k = Math.max(lo, 1e-3)
  const left = Math.min(...points.map((p) => k * (p.x - cx)))
  const right = Math.max(...points.map((p) => k * (p.x - cx) + p.w))
  const top = Math.min(...points.map((p) => k * (p.y - cy)))
  const bottom = Math.max(...points.map((p) => k * (p.y - cy)))
  return { k, x: cx + (left + right) / 2 / k, y: cy + (top + bottom) / 2 / k }
}

const LABEL_H = 14
const LABEL_GAP = 4

/** Screen box of a label `w` wide and `h` high (default: at the 12 px label size) on `side` of a node at (x, y) with radius r. */
export function labelBox({ x, y, r, w, h = LABEL_H }, side) {
  if (side === 'right') return [x + r + LABEL_GAP, y - h / 2, x + r + LABEL_GAP + w, y + h / 2]
  if (side === 'left') return [x - r - LABEL_GAP - w, y - h / 2, x - r - LABEL_GAP, y + h / 2]
  if (side === 'below') return [x - w / 2, y + r + LABEL_GAP, x + w / 2, y + r + LABEL_GAP + h]
  return [x - w / 2, y - r - LABEL_GAP - h, x + w / 2, y - r - LABEL_GAP]
}

export const overlaps = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]
const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi))
/** Whether `box` touches the circle of node n (its nearest point is closer than the radius). */
export const hitsNode = (box, n) => Math.hypot(clamp(n.x, box[0], box[2]) - n.x, clamp(n.y, box[1], box[3]) - n.y) < n.r
