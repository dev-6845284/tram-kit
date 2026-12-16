// The Health tab as a launch-control checklist (no DOM, so test/launch.test.ts runs it in Node): checks in
// groups (Agents, Vault & source, Memory), each group with its worst light and a go count, under one overall
// verdict ("GO — all 14 checks pass" / "HOLD — 2 need attention, 1 to review"). Checks: launch-checks.js.
import { agentChecks, memoryChecks, vaultChecks } from './launch-checks.js'

/** Each light's screen-reader word and its glyph (the shape comes from CSS: colour is never the only cue). */
export const LIGHTS = {
  go: { word: 'go', glyph: '✓' },
  info: { word: 'to review', glyph: 'i' },
  unknown: { word: 'not checked', glyph: '?' },
  warn: { word: 'needs attention', glyph: '!' },
  nogo: { word: 'no-go', glyph: '✕' }
}
const RANK = { go: 0, info: 1, unknown: 2, warn: 3, nogo: 4 }

/** The worst of `lights` (go for none). */
export function worst(lights) {
  return lights.reduce((w, l) => ((RANK[l] ?? 2) > RANK[w] ? l : w), 'go')
}

/** Counts by kind: `go` (go and to-review), `attention` (warn, no-go), `review`, `unchecked`, `total`. */
export function tally(checks) {
  const n = (...ls) => checks.filter((c) => ls.includes(c.light)).length
  return { go: n('go', 'info'), attention: n('warn', 'nogo'), review: n('info'), unchecked: n('unknown'), total: checks.length }
}

const extras = (t) => [t.review ? `${t.review} to review` : null, t.unchecked ? `${t.unchecked} not checked` : null].filter(Boolean)

/** The overall line: `{ light, word: 'GO' | 'HOLD', text }`. */
export function verdictOf(checks) {
  const t = tally(checks)
  if (t.attention) {
    const light = checks.some((c) => c.light === 'nogo') ? 'nogo' : 'warn'
    const text = [`${t.attention} ${t.attention === 1 ? 'needs' : 'need'} attention`, ...extras(t)].join(', ')
    return { light, word: 'HOLD', text: `HOLD — ${text}` }
  }
  const pass = t.unchecked ? `${t.go} of ${t.total} checks pass` : `all ${t.total} ${t.total === 1 ? 'check passes' : 'checks pass'}`
  return { light: 'go', word: 'GO', text: `GO — ${[pass, ...extras(t)].join(', ')}` }
}

/** The group header's screen-reader name: `Memory: 4 of 6 go, 2 need attention`. */
export function groupLabel(group) {
  const t = tally(group.checks)
  const parts = [`${group.go} of ${group.total} go`, t.attention ? `${t.attention} ${t.attention === 1 ? 'needs' : 'need'} attention` : null, ...extras(t)]
  return `${group.name}: ${parts.filter(Boolean).join(', ')}`
}

/** A check row's screen-reader name: `Missing files, needs attention, 9 missing`. */
export function checkLabel(check) {
  return `${check.name}, ${LIGHTS[check.light]?.word ?? check.light}, ${check.value}`
}

function group(id, name, checks) {
  const t = tally(checks)
  return { id, name, checks, light: worst(checks.map((c) => c.light)), go: t.go, total: t.total, problem: t.attention > 0 }
}

/**
 * The whole checklist: `{ verdict, groups: [{ id, name, light, go, total, problem, checks }] }`.
 * `status`: the worker's Status (agents, split, producer, warnings, stats); `nodes`: every node of the export.
 */
export function launchModel({ nodes = [], status = null, now = new Date() } = {}) {
  const groups = [
    group('agents', 'Agents', agentChecks(status?.agents, now)),
    group('vault', 'Vault & source', vaultChecks(status)),
    group('memory', 'Memory', memoryChecks(nodes, status?.stats))
  ]
  return { verdict: verdictOf(groups.flatMap((g) => g.checks)), groups }
}

const has = (v, q) => String(v ?? '').toLowerCase().includes(q)
const factMatches = (row, q) => [row.node.title, row.node.key, ...row.problems.flatMap((p) => [p.target, p.detail])].some((v) => has(v, q))

/**
 * Narrows the checklist to `query` (case-insensitive): a check stays when its name, value or lines match, or
 * any of its facts does; then only the matching facts stay (`matched: true` opens the row). Groups left empty go.
 */
export function searchChecks(groups, query) {
  const q = String(query ?? '').trim().toLowerCase()
  if (!q) return groups
  return groups.map((g) => {
    const checks = g.checks.flatMap((c) => {
      const facts = (c.facts ?? []).filter((r) => factMatches(r, q))
      if (facts.length) return [{ ...c, facts, matched: true }]
      return [c.name, c.value, ...(c.lines ?? []).map((l) => l.text)].some((v) => has(v, q)) ? [c] : []
    })
    return { ...g, checks }
  }).filter((g) => g.checks.length)
}
