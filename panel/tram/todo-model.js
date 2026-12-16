// The to-do list's model: TaskMem tasks grouped by project and wave, in the tree's order, with
// the list's own filter (open, in progress, done today) and search. Read-only and pure (no DOM):
// tests run it in Node. Data is what `tm export graph` gives (stages.js has set `stage`).
import { matchRank } from './data.js'

export const TODO_FILTERS = [
  { id: 'open', label: 'Open' },
  { id: 'progress', label: 'In progress' },
  { id: 'today', label: 'Done today' }
]
const OPEN = new Set(['new', 'defined', 'progress', 'blocked'])
const DASH = /^(.+?)\s+[-–—]\s+(.+)$/
const CAPS_WORD = /^[A-Z0-9][A-Z0-9&+'./]*$/
const VERSION = /^v\d+$/

/** `CODENAME - description` (or `CODENAME v2 - …`, or a leading capitals run): { codename, rest }; codename null when there is none. */
export function splitCodename(title) {
  const text = String(title ?? '').trim()
  const words = text.split(/\s+/)
  let n = 0
  while (n < words.length && (CAPS_WORD.test(words[n]) || (n > 0 && VERSION.test(words[n])))) n++
  const head = words.slice(0, n).join(' ')
  const hasLetter = /[A-Z]/.test(head)
  const dash = DASH.exec(text)
  if (dash && n && dash[1] === head && hasLetter && head.length >= 2) return { codename: head, rest: dash[2] }
  // No dash right after it: two or more capital words still name the work (`TODO VIEW probe - …`).
  if (n >= 2 && n < words.length && hasLetter) return { codename: head, rest: words.slice(n).join(' ').replace(/^[-–—]\s*/, '') }
  return { codename: null, rest: text }
}

/** The local calendar day (YYYY-MM-DD) of an ISO date or datetime; a bare date stays as it is. */
export function localDay(iso) {
  if (!iso) return null
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso
  const at = new Date(iso)
  if (Number.isNaN(at.getTime())) return null
  const pad = (v) => String(v).padStart(2, '0')
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`
}

/** Does a task pass the list filter? `today`: the local day (YYYY-MM-DD). Done today uses `updated`, the export's only date. */
export function passesTodoFilter(node, filter, today) {
  if (filter === 'progress') return node.stage === 'progress'
  if (filter === 'today') return node.stage === 'done' && localDay(node.updated) === today
  return OPEN.has(node.stage)
}

/** Search over the codename, the title and the key (data.js matchRank). */
export function matchesQuery(node, query) {
  const q = String(query ?? '').trim().toLowerCase()
  return !q || matchRank(node, q) >= 0
}

function rowOf(node, depth) {
  const { codename, rest } = splitCodename(node.title)
  return { key: node.key, node, depth, codename, rest }
}

/**
 * The groups the list shows: [{ key, project, wave, rows: [{ key, node, depth, codename, rest }] }]
 * in the tree's order (`forest`: tree-model.js Forest). A task with no wave above it groups under
 * its project; one with neither under `null`. `keep(node)`: the ticks and tree filter (tickedKeep).
 * Subtasks show indented under their task when it is listed too.
 */
export function todoGroups(forest, { filter = 'open', query = '', keep = () => true, today }) {
  const groups = []
  const byKey = new Map()
  const groupFor = (project, wave) => {
    const key = wave?.key ?? project?.key ?? ''
    if (!byKey.has(key)) {
      const group = { key, project: project ?? null, wave: wave ?? null, rows: [] }
      byKey.set(key, group)
      groups.push(group)
    }
    return byKey.get(key)
  }
  const walk = (node, ctx) => {
    let next = ctx
    if (node.kind === 'project') next = { project: node, wave: null, depth: 0 }
    else if (node.kind === 'wave') next = { ...ctx, wave: node, depth: 0 }
    else if (node.kind === 'task') {
      const shows = keep(node) && passesTodoFilter(node, filter, today) && matchesQuery(node, query)
      if (shows) groupFor(ctx.project, ctx.wave).rows.push(rowOf(node, ctx.depth))
      next = { ...ctx, depth: shows ? ctx.depth + 1 : ctx.depth }
    }
    for (const child of forest.children(node.key)) walk(child, next)
  }
  for (const root of forest.roots) walk(root, { project: null, wave: null, depth: 0 })
  return groups.filter((g) => g.rows.length)
}

/**
 * The list's keep: a task shows only when its own tree box is ticked (Selection.isOn), whatever
 * the tree's "Tree ticks" reach says (by default ticks reach only the graph, so the tree's own
 * keep let every task through). A partly ticked parent never pulls in its unticked children.
 * `allows(node)`: the type × stage filter as the tree applies it.
 */
export function tickedKeep(selection, allows = () => true) {
  return (node) => selection.isOn(node.key) && allows(node)
}

/** Tasks the ticks keep (`ticked`) out of all tasks (`total`), before the list filter and search. */
export function todoScope(forest, keep) {
  let ticked = 0
  let total = 0
  for (const node of forest.byKey.values()) {
    if (node.kind !== 'task') continue
    total++
    if (keep(node)) ticked++
  }
  return { ticked, total }
}

/** The one-line note above the list: where its tasks come from, or what to do when nothing ticked holds any. */
export function scopeNote({ ticked, total }) {
  const tasks = (n) => `${n} ${n === 1 ? 'task' : 'tasks'}`
  if (!ticked) return { empty: true, text: 'No ticked tree item holds tasks. Tick projects or waves in the Tree tab.' }
  if (ticked === total) return { empty: false, text: `All tree items ticked · ${tasks(total)}. Untick in the Tree tab to narrow.` }
  return { empty: false, text: `From ticked tree items · ${ticked} of ${tasks(total)}` }
}

/** How many rows the groups hold. */
export function rowCount(groups) {
  return groups.reduce((sum, g) => sum + g.rows.length, 0)
}
