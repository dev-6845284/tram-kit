// The Health tab's Setup section model (no DOM, so test/setup.test.ts runs it in Node): one row per AI client
// TaskMem found on the producing host, "ready" or "N steps left", and for each failing check the command to copy
// or the step to take. The data is the worker's AgentsView (src/worker/agents.ts), statuses and enums only.
// Commands are fixed TaskMem commands without paths: `tm doctor --agents --fix-hint <id>` prints the exact one,
// with this computer's paths, in the user's terminal.

export const CLIENTS = { 'claude-code': 'Claude Code', codex: 'Codex', antigravity: 'Antigravity' }
const CLIENT_ORDER = Object.keys(CLIENTS)

/** Check names in display order; an unknown check from a newer TaskMem shows as its own words. */
export const CHECKS = { mcp: 'MCP server', hooks: 'Session hooks', hook_trust: 'Hook trust', skill: 'Skill', tool_lease: 'Long-tool lease' }
const CHECK_ORDER = Object.keys(CHECKS)

/** What a detail word means to a person (closed enum in the contract); unknown ones show as words. */
export const DETAILS = {
  tm_missing: 'the hook\'s tm command no longer exists', other_vault: 'points at another vault', partial: 'some events are missing',
  routed: 'goes through tm-route', remote: 'the vault is on the SSH host', untrusted: 'not trusted in Codex yet',
  modified: 'changed since you trusted it', disabled: 'turned off', hash_rules_changed: 'Codex changed how it checks trust: look in /hooks',
  linked: 'linked', copy: 'an old copy', broken_link: 'the link is broken', cmd_missing: 'its command no longer exists'
}

const words = (id) => String(id).replace(/_/g, ' ')
const FIX_ID = /^[a-z]+\.[a-z_]{1,31}$/
const FIXABLE = new Set(['missing', 'outdated'])

const HINT = (id) => ({ kind: 'cmd', text: `tm doctor --agents --fix-hint ${id}` })
const CMD = (text) => () => ({ kind: 'cmd', text })
const ROUTE_CLAUDE = (fallback) => ({ os, route }) => (os === 'windows' && route ? { kind: 'cmd', text: 'tm-route install-claude' } : fallback)

/** Fix id → what to do. `cmd`: a command to copy; `step`: an instruction. Windows with tm-route uses its installer.
 * Skill fixes touch only the skills folder (`--no-hooks`), as TaskMem's own fix table (agent_fix.py) does. */
const FIXES = {
  'claude.mcp': ROUTE_CLAUDE(HINT('claude.mcp')),
  'claude.hooks': ROUTE_CLAUDE({ kind: 'cmd', text: 'tm hooks install --client claude' }),
  'claude.tool_lease': CMD('tm hooks install --tool-lease'),
  'claude.skill': CMD('tm hooks install --client claude --no-hooks'),
  'codex.mcp': () => HINT('codex.mcp'),
  'codex.hooks': CMD('tm hooks install --client codex'),
  'codex.tool_lease': CMD('tm hooks install --client codex'),  // TaskMem sends codex.hooks for it; kept for safety
  'codex.skill': CMD('tm hooks install --client codex --no-hooks'),
  'codex.trust': () => ({ kind: 'step', text: 'Open Codex, run /hooks and trust the TaskMem entries, then start a new Codex session.' }),
  // One installer writes all three Antigravity files (mcp_config.json, hooks.json, skills.json); it is idempotent
  'agy.mcp': CMD('tm hooks install --client antigravity'),
  'agy.hooks': CMD('tm hooks install --client antigravity'),
  'agy.skill': CMD('tm hooks install --client antigravity')
}

/** What to do for fix id `id`; ids TRAM does not know (a newer TaskMem) ask TaskMem for the command. */
export function fixFor(id, ctx = {}) {
  if (typeof id !== 'string' || !FIX_ID.test(id)) return null
  return (FIXES[id] ?? (() => HINT(id)))({ os: ctx.os ?? null, route: Boolean(ctx.route) })
}

/** Checks with a fix step (missing or outdated, and a fix id). */
export function stepsOf(agent) {
  return (agent?.checks ?? []).filter((c) => FIXABLE.has(c.status) && typeof c.fix === 'string' && FIX_ID.test(c.fix))
}

/** Setup steps left over all agents (the Health tab's count). */
export function stepsLeft(view) {
  return (view?.list ?? []).reduce((sum, a) => sum + stepsOf(a).length, 0)
}

export const stepWord = (n) => `${n} ${n === 1 ? 'step' : 'steps'}`

/** `Codex — ready` / `Codex — 2 steps left` (also its screen-reader name). */
export function rowText(agent) {
  const n = stepsOf(agent).length
  return `${CLIENTS[agent.client] ?? words(agent.client)} — ${n ? `${stepWord(n)} left` : 'ready'}`
}

const rank = (list, v) => (list.includes(v) ? list.indexOf(v) : list.length)

/** One line per check worth showing in an open row: failing ones with their fix in check order (hooks before their
 * trust: reinstalling hooks needs a new trust), then unknown ones (no fix). */
export function checkLines(agent, ctx = {}) {
  const shown = (agent?.checks ?? []).filter((c) => FIXABLE.has(c.status) || c.status === 'unknown')
  return shown
    .sort((a, b) => (a.status === 'unknown') - (b.status === 'unknown') || rank(CHECK_ORDER, a.id) - rank(CHECK_ORDER, b.id))
    .map((c) => ({
      id: c.id, status: c.status,
      label: CHECKS[c.id] ?? words(c.id),
      text: c.status === 'unknown' ? 'TaskMem could not check this' : `${c.status}${c.detail ? `: ${DETAILS[c.detail] ?? words(c.detail)}` : ''}`,
      fix: FIXABLE.has(c.status) ? fixFor(c.fix, ctx) : null
    }))
}

/**
 * The section's model, or null when it is hidden (an export before tram.graph/1.4, or no agent detected).
 * `{ note, failed, rows: [{ client, text, steps, ready, lines }] }`; rows by steps left, then client order.
 */
export function setupModel(view) {
  if (!view || typeof view !== 'object') return null
  const ctx = { os: view.os, route: view.route }
  const note = view.host ? `Checked on ${view.host}: run these commands there.` : null
  if (view.failed) return { note, failed: true, rows: [] }
  const rows = (view.list ?? []).filter((a) => CLIENTS[a.client]).map((a) => {
    const steps = stepsOf(a).length
    return { client: a.client, text: rowText(a), steps, ready: steps === 0, lastSeen: a.last_seen ?? null, lines: checkLines(a, ctx) }
  })
  if (!rows.length) return null
  rows.sort((a, b) => b.steps - a.steps || rank(CLIENT_ORDER, a.client) - rank(CLIENT_ORDER, b.client))
  return { note, failed: false, rows }
}
