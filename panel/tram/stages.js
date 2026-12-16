// Maps TaskMem's states onto the panel's seven stages (new, defined, progress, blocked, done,
// canceled, archived) and its kinds onto filter types. Pure: tests run it in Node.
//
// Tasks:   cancelled → canceled, done → done, in-progress → progress; a todo task waiting on an
//          unfinished dependency → blocked; a todo task with a scope (size) → defined, else new;
//          an open task a live agent is working on → progress.
// Waves and projects: from the tasks under them (any in progress → progress, open ones → defined,
//          all closed → done, none → new).
// Memory:  superseded → canceled, else defined. Agents: ended → done; Orca says waiting or
//          blocked → blocked; attached to a task → progress; else new.
// Anything archived (flag or state) → archived. Working agents (they pulse): workingAgents.

const AGENT_KINDS = new Set(['session', 'sub'])
const CLOSED = new Set(['done', 'canceled', 'archived'])
const OPEN = new Set(['new', 'defined', 'blocked'])

/** The filter column of a node. */
export function typeOf(node, byKey) {
  switch (node.kind) {
    case 'realm': return 'realm'
    case 'core': case 'trunk': case 'branch': return 'structure'
    case 'fact': return 'fact'
    case 'summary': case 'tsummary': return 'summary'
    case 'project': return 'project'
    case 'wave': return 'wave'
    case 'session': return 'agent'
    case 'sub': return 'subagent'
    case 'task': {
      if (node.role === 'leaf') return 'subtask'
      if (node.role === 'branch') return 'task'
      return byKey.get(node.tree_parent)?.kind === 'task' ? 'subtask' : 'task'
    }
    default: return 'structure'
  }
}

const isArchived = (node) => node.archived || node.state === 'archived'

function taskStage(node) {
  if (isArchived(node)) return 'archived'
  const s = String(node.state).toLowerCase()
  if (s === 'cancelled' || s === 'canceled') return 'canceled'
  if (s === 'done' || s === 'completed' || s === 'closed') return 'done'
  if (/progress|doing|review/.test(s)) return 'progress'
  if (/block|wait|hold/.test(s)) return 'blocked'
  return node.size ? 'defined' : 'new'
}

function agentStage(node, work, orca) {
  if (isArchived(node)) return 'archived'
  if (node.ended || (node.state && node.state !== 'live')) return 'done'
  const status = node.session_id ? orca[node.session_id] : undefined
  if (status === 'blocked' || status === 'waiting') return 'blocked'
  return work.has(node.key) ? 'progress' : 'new'
}

function memoryStage(node) {
  if (isArchived(node)) return 'archived'
  return node.state === 'superseded' ? 'canceled' : 'defined'
}

/** Stage of a wave or project from the stages of the tasks below it. */
function containerStage(node, tally) {
  if (isArchived(node)) return 'archived'
  if (!tally) return 'new'
  if (tally.progress) return 'progress'
  if (tally.open) return 'defined'
  return tally.closed ? 'done' : 'new'
}

/** Counts the stages of every task under each wave and project, walking up `tree_parent`. */
function tallies(nodes, byKey) {
  const out = new Map()
  for (const node of nodes) {
    if (node.kind !== 'task') continue
    const bucket = node.stage === 'progress' ? 'progress' : OPEN.has(node.stage) ? 'open' : 'closed'
    const seen = new Set()
    let up = byKey.get(node.tree_parent)
    while (up && !seen.has(up.key)) {
      seen.add(up.key)
      if (up.kind === 'wave' || up.kind === 'project') {
        const t = out.get(up.key) ?? { progress: 0, open: 0, closed: 0 }
        t[bucket]++
        out.set(up.key, t)
      }
      up = byKey.get(up.tree_parent)
    }
  }
  return out
}

/**
 * Sets `type` and `stage` on every node and `agentLoose` on agent edges that are not work
 * links. `orca` maps AI session ids to Orca's agent status.
 */
export function annotate(nodes, edges, orca = {}) {
  const byKey = new Map(nodes.map((n) => [n.key, n]))
  const work = new Set()
  const worked = new Set()
  const deps = new Map()
  for (const e of edges) {
    const source = byKey.get(e.source)
    if (e.type === 'task' && source && AGENT_KINDS.has(source.kind)) {
      work.add(e.source)
      if (!source.ended && !isArchived(source)) worked.add(e.target)
    }
    else if (source && (AGENT_KINDS.has(source.kind) || AGENT_KINDS.has(byKey.get(e.target)?.kind))) e.agentLoose = true
    if (e.type === 'dependencies') {
      if (!deps.has(e.source)) deps.set(e.source, [])
      deps.get(e.source).push(e.target)
    }
  }
  for (const node of nodes) {
    node.type = typeOf(node, byKey)
    if (node.kind === 'task') node.stage = taskStage(node)
  }
  for (const node of nodes) {
    if (node.kind !== 'task' || (node.stage !== 'new' && node.stage !== 'defined')) continue
    const waiting = (deps.get(node.key) ?? []).some((k) => byKey.get(k) && !CLOSED.has(byKey.get(k).stage))
    if (worked.has(node.key)) node.stage = 'progress'
    else if (waiting) node.stage = 'blocked'
  }
  const tally = tallies(nodes, byKey)
  for (const node of nodes) {
    if (node.kind === 'task') continue
    if (node.kind === 'wave' || node.kind === 'project') node.stage = containerStage(node, tally.get(node.key))
    else if (AGENT_KINDS.has(node.kind)) node.stage = agentStage(node, work, orca)
    else node.stage = memoryStage(node)
  }
  return byKey
}

/** Re-derives only the agents' stages (Orca status changed; the graph did not). */
export function restageAgents(nodes, edges, orca = {}) {
  const work = new Set(edges.filter((e) => e.type === 'task').map((e) => e.source))
  const changed = []
  for (const node of nodes) {
    if (!AGENT_KINDS.has(node.kind)) continue
    const stage = agentStage(node, work, orca)
    if (stage !== node.stage) {
      node.stage = stage
      changed.push(node.key)
    }
  }
  return changed
}

/** An agent's heartbeat this recent (ms) counts as working when Orca has no status for it. */
export const RECENT_MS = 5 * 60 * 1000

/** A session or sub-agent that has not ended (state live, not archived); also agent-hint-model.js. */
export const liveAgent = (node) => node && AGENT_KINDS.has(node.kind) && !node.ended && node.state === 'live' && !isArchived(node)

/** Orca's word if it has one for the session, else a heartbeat (or update) within RECENT_MS. */
function busy(node, orca, now) {
  const status = node.session_id ? orca[node.session_id] : undefined
  if (status) return status === 'working'
  const at = Date.parse(node.heartbeat ?? node.updated ?? '')
  return Number.isFinite(at) && now - at < RECENT_MS
}

/**
 * Keys of the agents working right now: live sessions that are busy, and live sub-agents that are
 * busy themselves or sit under a busy live session (the export gives a sub-agent no heartbeat of
 * its own after it starts). `orca`: Orca's agent status by session id.
 */
export function workingAgents(nodes, orca = {}, now = Date.now()) {
  const byKey = new Map(nodes.map((n) => [n.key, n]))
  const out = new Set()
  for (const node of nodes) {
    if (!liveAgent(node)) continue
    const parent = node.kind === 'sub' ? byKey.get(node.tree_parent) : null
    if (busy(node, orca, now) || (liveAgent(parent) && busy(parent, orca, now))) out.add(node.key)
  }
  return out
}
