// Which Orca workspace a task or an agent runs in (src/worker/orca-links.ts), shown as
// "Workspace: <name>" with a copy button; hidden when Orca has placed none of its agents. The
// worker sends only session id -> workspace name (`tram.context` `workspaces`), never ids or
// paths, and TRAM Kit opens nothing in Orca. A task links through the agents holding it or one of
// its subtasks; an agent through its own session and the sessions above it.
import { copyText } from './copy.js'
import { el, icon } from './ui.js'

export const AGENT_KINDS = new Set(['session', 'sub'])
const MAX_DEPTH = 8

/** The task and its subtasks, through incoming `parentId` links (`links`: data.js linkIndex). */
function taskFamily(key, links, depth = 0, out = new Set()) {
  if (out.has(key) || depth > MAX_DEPTH) return out
  out.add(key)
  for (const l of links.get(key) ?? []) if (l.incoming && l.type === 'parentId') taskFamily(l.key, links, depth + 1, out)
  return out
}

/** Agent nodes for `node`: those holding the task or a subtask; for an agent, it and the agents above it. */
function agentsFor(node, byKey, links) {
  if (AGENT_KINDS.has(node.kind)) {
    const chain = []
    for (let at = node; at && AGENT_KINDS.has(at.kind) && chain.length < MAX_DEPTH; at = byKey.get(at.tree_parent)) chain.push(at)
    return chain
  }
  if (node.kind !== 'task') return []
  const agents = []
  for (const key of taskFamily(node.key, links)) {
    for (const l of links.get(key) ?? []) {
      const agent = l.incoming && l.type === 'task' ? byKey.get(l.key) : null
      if (agent && AGENT_KINDS.has(agent.kind)) agents.push(agent)
    }
  }
  return agents
}

/** AI session ids that may lead to `node`'s workspace: live agents first, then by last heartbeat. Pure. */
export function linkSessions(node, byKey, links) {
  if (!node) return []
  const agents = agentsFor(node, byKey, links)
  const own = AGENT_KINDS.has(node.kind)
  const sorted = own ? agents : [...agents].sort((a, b) => Number(Boolean(a.ended)) - Number(Boolean(b.ended)) || (b.heartbeat ?? '').localeCompare(a.heartbeat ?? ''))
  return [...new Set(sorted.map((a) => a.session_id).filter(Boolean))]
}

/** `{ sessions, name }` when Orca has named a workspace for `node`, else null. Pure. */
export function workspaceLink(node, index, ctx) {
  if (!node || !index) return null
  const places = ctx?.workspaces ?? {}
  const sessions = linkSessions(node, index.byKey, index.links).filter((id) => Object.hasOwn(places, id) && places[id])
  return sessions.length ? { sessions, name: places[sessions[0]] } : null
}

export class OrcaLinks {
  /** `say(text)`: a short visible notice (the footer); a live region here reads it out too. */
  constructor({ say }) {
    this.say = say
    this.ctx = null
    this.index = null
    this.live = el('div', { class: 'sr-only', role: 'status', 'aria-live': 'polite' })
    document.body.append(this.live)
  }

  /** Orca's view (`tram.context`) and the graph's link index (data.js linkIndex). */
  update({ ctx, index }) {
    if (ctx !== undefined) this.ctx = ctx
    if (index !== undefined) this.index = index
  }

  forNode(node) {
    return workspaceLink(node, this.index, this.ctx)
  }

  tell(text) {
    this.live.textContent = text
    this.say?.(text)
  }

  async copy(name) {
    const ok = await copyText(name)
    this.tell(ok ? `Copied workspace name ${name}` : `Could not copy workspace name ${name}`)
  }

  /**
   * "Workspace: <name>" as one button that copies the name, or null when no workspace is known.
   * `compact` (to-do rows) shows only the name; the label always says what it is and does.
   */
  workspaceChip(node, { compact = false, ...props } = {}) {
    const link = this.forNode(node)
    if (!link) return null
    const label = `Workspace ${link.name}: copy its name`
    return el('button', {
      type: 'button', class: `ws-chip${compact ? ' compact' : ''}`, title: `Orca workspace ${link.name}. Copy its name`, 'aria-label': label,
      ...props, onclick: () => void this.copy(link.name)
    }, [el('span', { class: 'ws-name', text: compact ? link.name : `Workspace: ${link.name}` }), icon('copy')])
  }
}
