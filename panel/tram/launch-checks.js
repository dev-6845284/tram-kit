// The Health checklist's checks (no DOM, so test/launch.test.ts runs them in Node), one builder per group.
// A check: `{ id, name, light, value, means?, fix?: [{ text, cmd? }], lines?: [{ text, fix? }], facts?, code? }`.
// Lights: go, info (to review; counts as go), warn (needs attention), nogo, unknown (not checked).
// TaskMem computes every check; the panel only groups, lights and words them.
import { setupModel, stepWord } from './setup-model.js'
import { codeInfo, HEALTH_CODES, healthGroups } from './health-model.js'
import { ago } from './claim-model.js'
import { agentWords, memoryWords, splitWords, WORDS } from './launch-fixes.js'

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** Agents: one check per AI client TaskMem found, or one row saying why there are none. */
export function agentChecks(view, now = new Date()) {
  if (!view || typeof view !== 'object') return [{ id: 'agents', name: 'Agent setup', light: 'unknown', value: 'not reported', ...WORDS.agentsOld }]
  if (view.failed) return [{ id: 'agents', name: 'Agent setup', light: 'unknown', value: 'check failed', ...WORDS.agentsFailed }]
  const model = setupModel(view)
  if (!model) return [{ id: 'agents', name: 'Agents', light: 'warn', value: 'none found', ...WORDS.agentsNone }]
  return model.rows.map((row) => agentCheck(row, model.note, now))
}

function agentCheck(row, note, now) {
  const name = row.text.split(' — ')[0]
  const seen = ago(row.lastSeen, now)
  const lines = [seen ? { text: `Last seen ${seen}.` } : null, note && row.steps ? { text: note } : null].filter(Boolean)
  const base = { id: `agent:${row.client}`, name, lines }
  if (!row.steps) {
    const unknown = row.lines.map((l) => ({ text: `${l.label}: ${l.text}.` }))
    return { ...base, light: 'go', value: 'ready', lines: [...lines, ...unknown, ...(unknown.length ? [] : [{ text: 'Every check passed.' }])] }
  }
  const missing = row.lines.some((l) => l.status === 'missing')
  const unchecked = row.lines.filter((l) => !l.fix).map((l) => ({ text: `${l.label}: ${l.text}.` }))
  return { ...base, lines: [...lines, ...unchecked], light: missing ? 'nogo' : 'warn', value: stepWord(row.steps), ...agentWords(name, row.lines) }
}

/** `tram.graph/1.4` → { major: 1, minor: 4 }; null for anything else. */
export function graphVersion(contract) {
  const m = typeof contract === 'string' ? /^tram\.graph\/(\d+)(?:\.(\d+))?$/.exec(contract) : null
  return m ? { major: Number(m[1]), minor: Number(m[2] ?? 0) } : null
}

/** Vault & source: TaskMem, the graph format, which vault is shown, the vault split, export warnings. */
export function vaultChecks(status) {
  const s = status ?? {}
  return [taskmemCheck(s), graphCheck(s), shownCheck(s), splitCheck(s), exportCheck(s)]
}

function taskmemCheck(s) {
  if (s.demo) return { id: 'taskmem', name: 'TaskMem', light: 'info', value: 'demo data', means: 'The panel shows synthetic demo notes, not a TaskMem vault.', fix: [{ text: 'Turn demo mode off with the Demo badge in the header.' }] }
  const version = s.producer?.taskmem
  const lines = [s.tmPath ? { text: `Command: ${s.tmPath}` } : null, s.sshHost ? { text: `Run on ${s.sshHost} over SSH.` } : null].filter(Boolean)
  return { id: 'taskmem', name: 'TaskMem', light: 'go', value: version ? `v${version}` : 'found', lines }
}

function graphCheck(s) {
  const contract = s.producer?.contract
  const v = graphVersion(contract)
  if (!v) return { id: 'graph', name: 'Graph format', light: 'unknown', value: 'unknown', ...WORDS.graphNone }
  const value = `${v.major}.${v.minor}`
  const lines = [{ text: `The export is ${contract}; this TRAM Kit reads up to tram.graph/1.4.` }]
  if (v.major === 1 && v.minor < 4) return { id: 'graph', name: 'Graph format', light: 'warn', value, lines, ...WORDS.graphOld }
  return { id: 'graph', name: 'Graph format', light: 'go', value, lines }
}

function shownCheck(s) {
  const value = s.demo ? 'demo data' : s.source === 'remote' ? 'SSH host' : 'this computer'
  const how = { auto: 'The Vault setting follows the focused workspace.', local: 'The Vault setting is This computer.', remote: 'The Vault setting is SSH host.' }[s.mode]
  const where = s.demo ? null : s.source === 'remote' ? `${s.sshHost}:${s.vault || 'its vault'}` : s.vault || null
  return { id: 'shown', name: 'Vault shown', light: 'go', value, lines: [where ? { text: `Vault: ${where}` } : null, how ? { text: how } : null].filter(Boolean) }
}

function splitCheck(s) {
  const split = s.split && typeof s.split.text === 'string' && s.split.text ? s.split : null
  if (!split) return { id: 'split', name: 'Vault split', light: 'go', value: 'none', lines: [{ text: 'Agents write to the vault this panel shows.' }] }
  const warning = split.level === 'warning'
  return {
    id: 'split', name: 'Vault split', light: warning ? 'nogo' : 'warn', value: warning ? 'split' : 'new agents',
    lines: [{ text: `${split.text}.` }], ...splitWords(split.level, s.source)
  }
}

function exportCheck(s) {
  const warnings = Array.isArray(s.warnings) ? s.warnings.filter((w) => typeof w === 'string') : []
  const unresolved = Number(s.stats?.unresolved) || 0
  if (!warnings.length && !unresolved) return { id: 'export', name: 'Export', light: 'go', value: 'clean' }
  const value = warnings.length ? plural(warnings.length, 'warning') : `${unresolved} unresolved`
  const lines = [...(unresolved ? [{ text: `${plural(unresolved, 'link')} point to no note.` }] : []), ...warnings.map((text) => ({ text }))]
  return { id: 'export', name: 'Export', light: 'warn', value, lines, ...WORDS.export }
}

/** Memory: the health check itself, one check per problem type (none: go) and paths on another machine. */
export function memoryChecks(nodes, stats) {
  const h = stats?.health
  if (!h || typeof h !== 'object') return [{ id: 'health', name: 'Health check', light: 'unknown', value: 'not run', ...WORDS.healthOld }]
  const groups = healthGroups(nodes)
  const byCode = new Map(groups.map((g) => [g.code, g]))
  const codes = [...HEALTH_CODES.map((c) => c.id), ...groups.map((g) => g.code).filter((c) => !HEALTH_CODES.some((k) => k.id === c))]
  const facts = Number(h.facts) || 0
  const flagged = new Set(groups.flatMap((g) => g.rows.map((r) => r.node.key))).size
  const checks = [{ id: 'health', name: 'Facts checked', light: 'go', value: plural(facts, 'fact'), lines: [{ text: `${plural(facts, 'active fact')} checked, ${flagged} to review.` }] }]
  checks.push(...codes.map((code) => codeCheck(code, byCode.get(code))))
  if (h.unchecked_paths) checks.push({ id: 'unchecked', name: 'Other machine', light: 'info', value: `${plural(h.unchecked_paths, 'path')}`, ...WORDS.unchecked })
  return checks
}

function codeCheck(code, group) {
  const words = memoryWords(code, codeInfo(code))
  const base = { id: `memory:${code}`, code, name: words.name, facts: group?.rows ?? [] }
  if (!group) return { ...base, light: 'go', value: 'none' }
  return { ...base, light: group.info ? 'info' : 'warn', value: `${group.rows.length} ${words.unit}`, means: words.means, fix: words.fix }
}
