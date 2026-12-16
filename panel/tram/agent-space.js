// Room around agent nodes. ForceAtlas2 pulls an agent hard to the task it works on (layout.js
// edgeWeight) and pushes a node of degree 1 only weakly, so an agent ended up on top of its task, the
// more so with a theme that draws nodes larger (Christmas: 1.3) than the layout knew; in a crowded
// cluster the nearest clear spot could also be several rings out. After a fit, when the drawn sizes
// are known (fit.js), every agent that sits too close to another node, or too far from its task,
// moves to the nearest clear spot on a ring around its task, trying first the side that faces away
// from the crowd around the task. Pure: no DOM, no sigma.

/** Node kinds drawn as agents. */
export const AGENT_KINDS = new Set(['session', 'sub'])

/** The gap kept between an agent and any other node, as a share of the agent's drawn radius. */
export const AGENT_GAP = 1
/** An agent stays within this many diameters (the larger of it and its task) of its task's edge. */
export const AGENT_REACH = 2
/** A moved agent gets this much more gap, so the next fit's slightly different scale keeps it clear. */
const SLACK = 1.15
/** Within reach but nowhere clear by the full gap: these shares of it, in turn, still keep the nodes apart. */
const TIGHTER = [0.5, 0.2]
/** Directions tried on each ring around the task... */
const ANGLES = 24
/** ...and rings, each one agent radius further out. */
const RINGS = 24
/** The crowd around a task: other nodes within this many reaches of its edge. */
const CROWD = 2

const clearOf = (p, r, gap, others) => others.every((o) => Math.hypot(p[0] - o.x, p[1] - o.y) >= r + o.r + gap)

/** A deterministic direction for an agent sitting exactly on its anchor. */
function hashAngle(key) {
  let h = 0
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return ((h % 360) * Math.PI) / 180
}

/** The mean spot of `nodes`, or null when there are none. */
function centroid(nodes) {
  if (!nodes.length) return null
  return { x: nodes.reduce((s, n) => s + n.x, 0) / nodes.length, y: nodes.reduce((s, n) => s + n.y, 0) / nodes.length }
}

/** The direction from `from` to `to`, or null when they (nearly) coincide. */
const away = (from, to, eps) => (to && Math.hypot(to.x - from.x, to.y - from.y) > eps ? Math.atan2(to.y - from.y, to.x - from.x) : null)

/**
 * The first direction tried around `center`: away from the centre of the crowd of non-agent nodes
 * near it (its cluster), else away from the graph's centre, else the agent's present direction.
 */
function startAngle(agent, center, reach, crowd, middle) {
  const eps = Math.max(1e-6, agent.r * 0.25)
  const near = crowd.filter((n) => n !== center && Math.hypot(n.x - center.x, n.y - center.y) <= center.r + CROWD * reach + n.r)
  const fromCrowd = away(centroid(near) ?? center, center, eps)
  if (fromCrowd !== null) return fromCrowd
  const fromMiddle = away(middle ?? center, center, eps)
  if (fromMiddle !== null) return fromMiddle
  return away(center, agent, 1e-9) ?? hashAngle(agent.key)
}

/** The first spot on rings `from`..`to` round `center` clear of `others` by `gap`, or null. */
function scan(agent, center, start, gap, others, [from, to]) {
  const step = (2 * Math.PI) / ANGLES
  for (let ring = from; ring < to; ring++) {
    const dist = center.r + agent.r + gap + ring * agent.r
    for (let i = 0; i < ANGLES; i++) {
      // 0, +1, -1, +2, -2...: the preferred side first.
      const turn = i % 2 ? Math.ceil(i / 2) : -i / 2
      const a = start + turn * step
      const spot = [center.x + Math.cos(a) * dist, center.y + Math.sin(a) * dist]
      if (clearOf(spot, agent.r, gap, others)) return spot
    }
  }
  return null
}

/**
 * The nearest clear spot for `agent` ({ key, x, y, r }) around `anchor` ({ x, y, r }, or the agent's
 * own spot): within reach by the full gap, else by a tighter one, else further out by the full gap;
 * the outermost ring's first spot when none is clear. Returns [x, y, the gap it keeps].
 */
function ringSpot(agent, anchor, gap, others, middle) {
  const center = anchor ?? { x: agent.x, y: agent.y, r: 0 }
  const reach = reachOf(agent, anchor)
  const start = startAngle(agent, center, reach, others.filter((n) => !n.agent), middle)
  const inReach = (g) => [0, Math.max(1, Math.floor((reach - g) / agent.r) + 1)]
  for (const g of [gap, ...TIGHTER.map((share) => share * gap)]) {
    const spot = scan(agent, center, start, g, others, inReach(g))
    if (spot) return [...spot, g]
  }
  const far = center.r + agent.r + gap + RINGS * agent.r
  const spot = scan(agent, center, start, gap, others, [0, RINGS]) ?? [center.x + Math.cos(start) * far, center.y + Math.sin(start) * far]
  return [...spot, gap]
}

/** How far from its anchor's edge an agent may sit: AGENT_REACH diameters of the larger of the two. */
const reachOf = (agent, anchor) => AGENT_REACH * 2 * Math.max(agent.r, anchor?.r ?? 0)

/** True when `agent` sits within reach of `anchor` (or has none). */
const nearAnchor = (agent, anchor) => !anchor || Math.hypot(agent.x - anchor.x, agent.y - anchor.y) - agent.r - anchor.r <= reachOf(agent, anchor)

/**
 * Where agents must move so each keeps `share` × its radius clear of every other node and stays
 * within AGENT_REACH of its anchor. `nodes`: [{ key, x, y, r, agent, anchor }] in one unit (screen px
 * after a fit), `anchor` the key of the node an agent belongs next to (its task, else its tree
 * parent). Agents already clear and near stay; earlier agents (by key) are placed first, later ones
 * keep clear of them. Returns Map key → [x, y].
 */
export function spaceAgents(nodes, share = AGENT_GAP) {
  const byKey = new Map(nodes.map((n) => [n.key, n]))
  const placed = nodes.filter((n) => !n.agent)
  const middle = centroid(placed)
  const agents = nodes.filter((n) => n.agent).sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
  const at = new Map()
  const moves = new Map()
  for (const agent of agents) {
    const gap = share * agent.r
    const anchor = agent.anchor && agent.anchor !== agent.key ? at.get(agent.anchor) ?? byKey.get(agent.anchor) ?? null : null
    const near = nearAnchor(agent, anchor)
    if (near && clearOf([agent.x, agent.y], agent.r, gap, placed)) {
      placed.push(agent)
      continue
    }
    const [x, y, kept] = ringSpot(agent, anchor, gap * SLACK, placed, middle)
    // Near its task and as clear as the best spot would be (a crowd): it stays, so passes do not churn.
    if (near && clearOf([agent.x, agent.y], agent.r, kept / SLACK, placed)) {
      placed.push(agent)
      continue
    }
    moves.set(agent.key, [x, y])
    const moved = { ...agent, x, y }
    at.set(agent.key, moved)
    placed.push(moved)
  }
  return moves
}
