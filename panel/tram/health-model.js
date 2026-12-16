// The Memory health list's model (no DOM, so test/health.test.ts runs it in Node): facts whose
// `health` problems TaskMem found (tram.graph/1.2, `tm memory health`), grouped by problem type.
// TaskMem computes every check; the panel only groups, counts and words them.

/** Problem types in list order: warnings first, then review items. Unknown codes go last, as is. */
export const HEALTH_CODES = [
  { id: 'dead_link', label: 'Dead links', hint: 'Links or cited ids that point to no note.' },
  { id: 'missing_path', label: 'Missing files', hint: 'Local paths that no longer exist where the vault is read.' },
  { id: 'superseded_ref', label: 'Cites a superseded fact', hint: 'Point it at the newer fact instead.' },
  { id: 'duplicate', label: 'Duplicates', hint: 'Same title or text as another fact of the realm.' },
  { id: 'closed_target', label: 'Links to closed work', hint: 'Done, cancelled or archived targets: often fine, worth a look.' }
]

const ORDER = new Map(HEALTH_CODES.map((c, i) => [c.id, i]))

/** The code's label and hint; an unknown code from a newer TaskMem shows as its own name. */
export function codeInfo(code) {
  return HEALTH_CODES.find((c) => c.id === code) ?? { id: code, label: code.replace(/_/g, ' '), hint: '' }
}

/** Problems of one node: the `health` list when it is a well-formed array, else []. */
export function problemsOf(node) {
  const list = Array.isArray(node?.health) ? node.health : []
  return list.filter((p) => p && typeof p.code === 'string')
}

/**
 * Groups `[{ code, label, hint, info, rows: [{ key, node, problems }] }]`: one row per fact per
 * code, rows by title. `query` (lower-cased match on title, key, target or detail) narrows them.
 */
export function healthGroups(nodes, { query = '' } = {}) {
  const q = query.trim().toLowerCase()
  const byCode = new Map()
  for (const node of nodes) {
    for (const p of problemsOf(node)) {
      if (q && !matches(node, p, q)) continue
      if (!byCode.has(p.code)) byCode.set(p.code, new Map())
      const rows = byCode.get(p.code)
      if (!rows.has(node.key)) rows.set(node.key, { key: `${p.code}:${node.key}`, node, problems: [] })
      rows.get(node.key).problems.push(p)
    }
  }
  const rank = (code) => ORDER.get(code) ?? HEALTH_CODES.length
  return [...byCode.entries()]
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
    .map(([code, rows]) => ({
      code, label: codeInfo(code).label, hint: codeInfo(code).hint,
      info: [...rows.values()].every((r) => r.problems.every((p) => p.severity === 'info')),
      rows: [...rows.values()].sort((a, b) => String(a.node.title).localeCompare(String(b.node.title)))
    }))
}

function matches(node, p, q) {
  return [node.title, node.key, p.target, p.detail].some((v) => String(v ?? '').toLowerCase().includes(q))
}

/** Facts with at least one problem; warning facts are those with any non-info problem. */
export function healthCounts(nodes) {
  let facts = 0
  let warn = 0
  for (const node of nodes) {
    const list = problemsOf(node)
    if (!list.length) continue
    facts++
    if (list.some((p) => p.severity !== 'info')) warn++
  }
  return { facts, warn }
}

/** The line above the list: what was checked, or why nothing could be. `stats` is the export's `stats`. */
export function healthScope(stats, counts) {
  const h = stats?.health
  if (!h || typeof h !== 'object') {
    return { checked: false, text: 'Memory health needs TaskMem with tram.graph/1.2 (tm memory health). Update TaskMem to see it.' }
  }
  const facts = `${h.facts ?? 0} active ${h.facts === 1 ? 'fact' : 'facts'} checked`
  const found = counts.facts ? `${counts.facts} to review` : 'no problems found'
  const other = h.unchecked_paths ? `; ${h.unchecked_paths} ${h.unchecked_paths === 1 ? 'path' : 'paths'} on another machine not checked` : ''
  return { checked: true, text: `${facts}, ${found}${other}. Read-only: fix or archive facts with TaskMem.` }
}

/** The tab's text: `Health` plus facts with warnings (info-only facts are not counted) and agent setup steps left. */
export function tabText(counts, steps = 0) {
  const n = counts.warn + steps
  return n ? `Health ${n}` : 'Health'
}

/** The tab's screen-reader name: names both counts (`Memory health, 2 setup steps, 3 facts to fix`). */
export function tabLabel(counts, steps = 0) {
  const parts = [steps ? `${steps} setup ${steps === 1 ? 'step' : 'steps'}` : null,
    counts.warn ? `${counts.warn} ${counts.warn === 1 ? 'fact' : 'facts'} to fix` : null].filter(Boolean)
  return ['Memory health', ...parts].join(', ')
}
