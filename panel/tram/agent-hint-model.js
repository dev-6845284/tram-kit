// Which live agents the graph leaves out, and why: unticked in the tree (agent sessions sit under
// "Realm global", or under the task they hold) or turned off in the type × stage filter. The graph
// notice (agent-hint.js) says so and offers Show agents. Pure: tests run it in Node.
import { liveAgent } from './stages.js'

/** The realm whose row holds agent sessions (and global memory): its tree row says so. */
export const AGENT_REALM = 'global'
export const AGENT_REALM_NOTE = 'agent sessions and global memory'

/**
 * What Realm global always selected keeps ticked: the Realm global row, and the live agents that
 * belong to it (realm global, or anywhere below its row; a session holding a task sits under the
 * task), since the graph shows a node only when its own box is ticked. Empty without Realm global.
 */
export function pinnedKeys(forest) {
  const realm = forest?.roots.find((n) => n.kind === 'realm' && n.realm === AGENT_REALM)
  if (!realm) return new Set()
  const out = new Set([realm.key])
  for (const key of forest.subtree(realm.key)) if (liveAgent(forest.byKey.get(key))) out.add(key)
  for (const node of forest.byKey.values()) if (node.realm === AGENT_REALM && liveAgent(node)) out.add(node.key)
  return out
}

/**
 * Live agents (sessions and sub-agents, stages.js liveAgent) the graph hides now. Only what applies
 * to the graph counts: ticks when the Tree ticks reach includes the graph, filter cells likewise.
 * Returns { keys, byTicks, byFilter, cells }: all hidden keys, the ones unticked, the ones the
 * filter leaves out, and the filter cells (`type|stage`) that hide them.
 */
export function hiddenAgents(nodes, filter, selection) {
  const byTicks = []
  const byFilter = []
  const cells = new Set()
  const ticks = selection.appliesTo('graph')
  const cellsOn = filter.appliesTo('graph')
  for (const node of nodes) {
    if (!liveAgent(node)) continue
    if (ticks && !selection.isOn(node.key)) byTicks.push(node.key)
    if (cellsOn && !filter.allows(node)) {
      byFilter.push(node.key)
      cells.add(`${node.type}|${node.stage}`)
    }
  }
  const keys = [...new Set([...byTicks, ...byFilter])]
  return { keys, byTicks, byFilter, cells: [...cells] }
}

/**
 * Show agents: ticks only the hidden agents (no other row, not their realm or task, which the graph
 * does not need to show an agent) and turns on only the filter cells that hide them. A saved
 * selection that no longer matches shows as unsaved, as after any tick; nothing is saved here.
 */
export function showAgents(hidden, filter, selection) {
  if (hidden.byTicks.length) {
    for (const key of hidden.byTicks) selection.off.delete(key)
    selection.active = selection.matchingSet()
  }
  if (hidden.cells.length) filter.set(hidden.cells, true)
  return { ticks: hidden.byTicks.length > 0, filter: hidden.cells.length > 0 }
}

/** Titles of the top tree rows (realms) the unticked agents sit under, e.g. ['Realm global']. */
export function agentRoots(forest, keys) {
  if (!forest) return []
  const out = new Set()
  for (const key of keys) {
    const top = forest.ancestors(key)[0] ?? key
    const node = forest.byKey.get(top)
    if (node) out.add(node.title || node.key)
  }
  return [...out].sort()
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`
const list = (items) => items.length <= 2 ? items.join(' and ') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`

/** The notice's one line: how many live agents are hidden, and by what. */
export function hintText(hidden, roots) {
  const head = `${plural(hidden.keys.length, 'live agent', 'live agents')} hidden from the graph`
  const where = roots.length ? ` under ${list(roots)}` : ''
  const ticks = hidden.byTicks.length ? `unticked in the tree${where}` : ''
  const cells = hidden.byFilter.length ? 'turned off in the filter' : ''
  return `${head}: ${[ticks, cells].filter(Boolean).join(', and ')}.`
}

/** The Why? text: where agents sit in the tree and what Show agents changes (`pinned`: Realm global always selected is on). */
export function whyText(hidden, pinned = false) {
  const parts = [
    'TaskMem keeps agent sessions in the tree under Realm global (a session that holds a task sits under that task, a sub-agent under its session).',
    'The graph leaves out rows you untick in the tree and the type × state cells you turn off in the filter.'
  ]
  const changes = [hidden.byTicks.length ? 'ticks only these agents' : '', hidden.byFilter.length ? 'turns on only their filter cells' : '']
  if (pinned && hidden.byTicks.length) parts.push('Realm global always selected keeps Realm global and its own agents ticked; these agents belong to another realm.')
  parts.push(`Show agents ${changes.filter(Boolean).join(' and ')}; your other ticks stay as they are.`)
  return parts.join(' ')
}

/** Whether to show the notice: some hidden agent the user has not dismissed it for. */
export function shouldShow(hidden, dismissed) {
  return hidden.keys.some((key) => !dismissed.has(key))
}
