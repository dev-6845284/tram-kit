// Visual encoding: shape and glyph by node type, colour by stage (work) or by memory kind.
// A theme gives every colour for Orca's light and dark modes (themes.js); colours must keep
// 3:1 contrast on the background (test/graph.test.ts).

/** Node kind → shape, glyph and base size. */
export const KINDS = {
  realm: { shape: 'circle', glyph: 'globe', size: 16, label: 'Realm' },
  core: { shape: 'circle', glyph: 'brain', size: 13, label: 'Memory core' },
  trunk: { shape: 'circle', glyph: 'network', size: 10, label: 'Trunk' },
  branch: { shape: 'circle', glyph: 'git-branch', size: 8, label: 'Branch' },
  fact: { shape: 'circle', glyph: 'lightbulb', size: 5, label: 'Fact' },
  summary: { shape: 'circle', glyph: 'scroll-text', size: 6, label: 'Summary' },
  tsummary: { shape: 'diamond', glyph: 'scroll-text', size: 6, label: 'Wave summary' },
  project: { shape: 'diamond', glyph: 'box', size: 12, label: 'Project' },
  wave: { shape: 'diamond', glyph: 'waves', size: 9, label: 'Wave' },
  task: { shape: 'square', glyph: 'list-checks', size: 6.5, label: 'Task' },
  session: { shape: 'triangle', glyph: 'bot', size: 10, label: 'Agent' },
  sub: { shape: 'triangle', glyph: 'sparkles', size: 7, label: 'Sub-agent' }
}

/** Filter columns: node types. */
export const TYPES = [
  { id: 'realm', label: 'Realm', glyph: 'globe' },
  { id: 'structure', label: 'Memory core, trunk, branch', glyph: 'network' },
  { id: 'fact', label: 'Fact', glyph: 'lightbulb' },
  { id: 'summary', label: 'Summary', glyph: 'scroll-text' },
  { id: 'project', label: 'Project', glyph: 'box' },
  { id: 'wave', label: 'Wave', glyph: 'waves' },
  { id: 'task', label: 'Task', glyph: 'list-checks' },
  { id: 'subtask', label: 'Subtask', glyph: 'circle-dot' },
  { id: 'agent', label: 'Agent', glyph: 'bot' },
  { id: 'subagent', label: 'Sub-agent', glyph: 'sparkles' }
]

/** Filter rows: stages every node maps to (stages.js). */
export const STAGES = [
  { id: 'new', label: 'New' },
  { id: 'defined', label: 'Defined' },
  { id: 'progress', label: 'In progress' },
  { id: 'blocked', label: 'Waiting / blocked' },
  { id: 'done', label: 'Done' },
  { id: 'canceled', label: 'Canceled' },
  { id: 'archived', label: 'Archived' }
]

/** Every colour a theme sets, with its label in the theme editor. */
export const COLOR_KEYS = [
  ['new', 'New'], ['defined', 'Defined'], ['progress', 'In progress'], ['blocked', 'Waiting / blocked'],
  ['done', 'Done'], ['canceled', 'Canceled'], ['archived', 'Archived'], ['memory', 'Fact'], ['summary', 'Summary'],
  ['structure', 'Memory structure'], ['agent', 'Agent link'], ['link', 'Links'], ['background', 'Background'],
  ['text', 'Labels']
]

const MEMORY_TYPES = new Set(['fact', 'summary'])
const STRUCTURE_SIZE = { realm: 1, core: 0.9, trunk: 0.8, branch: 0.7 }

/** The colour key of a node: its stage for work and agents, its kind for active memory. */
export function colorKey(node) {
  const stage = node.stage
  if (stage === 'archived' || stage === 'canceled') return stage
  if (node.type === 'realm' || node.type === 'structure') return 'structure'
  if (MEMORY_TYPES.has(node.type)) return node.type === 'fact' ? 'memory' : 'summary'
  return stage
}

export function glyph(node) {
  if (node.kind === 'task') {
    if (node.stage === 'done') return 'square-check-big'
    // Waiting is a shape cue too, so it never rests on the red alone (colour-blind safe).
    if (node.stage === 'blocked') return 'hourglass'
    return node.type === 'subtask' ? 'circle-dot' : 'list-checks'
  }
  return (KINDS[node.kind] ?? KINDS.fact).glyph
}

// A triangle's inner circle is small and sits low: its glyph is drawn smaller and lower (wider viewBox).
const TRIANGLE_VIEWBOX = encodeURIComponent('-9 -13 42 42')
const PLAIN_VIEWBOX = encodeURIComponent('0 0 24 24')

/** The node's icon as a data URL from `icons` (glyph name → URL), fitted to its shape. */
export function iconFor(node, icons) {
  const url = icons[glyph(node)]
  if (!url || (KINDS[node.kind] ?? KINDS.fact).shape !== 'triangle') return url
  return url.replace(`viewBox%3D%22${PLAIN_VIEWBOX}%22`, `viewBox%3D%22${TRIANGLE_VIEWBOX}%22`)
}

/** Every icon URL a node can get from iconFor. */
export function allIcons(icons) {
  const kinds = [...Object.keys(KINDS).map((kind) => ({ kind })), { kind: 'task', stage: 'done' }, { kind: 'task', stage: 'blocked' }, { kind: 'task', type: 'subtask' }]
  return [...new Set(kinds.map((node) => iconFor(node, icons)).filter(Boolean))]
}

export function nodeSize(node) {
  const base = (KINDS[node.kind] ?? KINDS.fact).size * 1.3
  return node.type === 'subtask' ? base * 0.75 : base
}

export function structureWeight(kind) {
  return STRUCTURE_SIZE[kind] ?? 0.7
}

/** Mixes two '#rrggbb' colours: t=1 gives `a`, t=0 gives `b`. */
export function mix(a, b, t) {
  const pa = parseHex(a)
  const pb = parseHex(b)
  const out = pa.map((v, i) => Math.round(v * t + pb[i] * (1 - t)))
  return `#${out.map((v) => v.toString(16).padStart(2, '0')).join('')}`
}

export function parseHex(hex) {
  const h = String(hex).replace('#', '')
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.padEnd(6, '0').slice(0, 6)
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) || 0)
}

/** Link kinds drawn differently (edgeKind), in legend order. */
export const EDGE_KINDS = [
  { id: 'work', label: 'Agent on its task' },
  { id: 'tree', label: 'Hierarchy' },
  { id: 'dependencies', label: 'Depends on' },
  { id: 'supersedes', label: 'Supersedes' },
  { id: 'agent', label: 'Agent to realm or main agent' },
  { id: 'link', label: 'Other link' }
]

/** The kind of a link: `work` is an agent's link to the task it works on. */
export function edgeKind(edge) {
  if (edge.type === 'task') return 'work'
  if (edge.type === 'dependencies' || edge.type === 'supersedes') return edge.type
  if (edge.agentLoose) return 'agent'
  return edge.tree ? 'tree' : 'link'
}

const EDGE_LOOKS = {
  work: (t) => ({ color: t.agent, size: 2.2 }),
  dependencies: (t) => ({ color: mix(t.defined, t.background, 0.55), size: 0.9 }),
  supersedes: (t) => ({ color: mix(t.memory, t.background, 0.5), size: 0.8 }),
  agent: (t) => ({ color: mix(t.agent, t.background, 0.35), size: 0.6 }),
  tree: (t) => ({ color: t.linkTree, size: 0.9 }),
  link: (t) => ({ color: t.link, size: 0.6 })
}

/**
 * Edge look by link kind: { color, size } and, from a theme package (themes.js resolvePackage),
 * `dash`/`gap` (px) and `gapColor`.
 */
export function edgeLook(edge, theme) {
  return kindLook(edgeKind(edge), theme)
}

/** The look of link kind `kind` (an EDGE_KINDS id) in `theme`, the theme package's own look over the built-in one. */
export function kindLook(kind, theme) {
  const look = EDGE_LOOKS[kind](theme)
  const own = theme.edgeLooks?.[kind]
  return own ? { ...look, ...own } : look
}

/** WCAG relative luminance contrast of two '#rrggbb' colours. */
export function contrast(a, b) {
  const lum = (hex) => {
    const [r, g, bl] = parseHex(hex).map((v) => {
      const c = v / 255
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl
  }
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

// Tasks look three ways (glyph): each is its own legend entry, listed where `task` is in KINDS.
const TASK_LOOKS = { 'list-checks': ['task', 'Task'], 'circle-dot': ['subtask', 'Subtask'], 'square-check-big': ['task-done', 'Task, done'], hourglass: ['task-blocked', 'Task, waiting'] }
const LOOK_ORDER = Object.keys(KINDS).flatMap((k) => (k === 'task' ? Object.values(TASK_LOOKS).map(([id]) => id) : [k]))
const AGENT_KINDS = new Set(['session', 'sub'])
/** What a stage colour means on an agent (stages.js agentStage). */
const AGENT_NOTES = { new: 'agent idle', progress: 'agent on a task', blocked: 'agent waiting', done: 'agent ended' }

/** How a node looks by type: { id, label, shape, glyph } (colour aside). */
export function lookOf(node) {
  const kind = KINDS[node.kind] ? node.kind : 'fact'
  const g = glyph({ ...node, kind })
  const [id, label] = kind === 'task' ? TASK_LOOKS[g] : [kind, KINDS[kind].label]
  return { id, label, shape: KINDS[kind].shape, glyph: g, kind }
}

const byOrder = (order) => (a, b) => order.indexOf(a.id) - order.indexOf(b.id)

/**
 * The legend of the shown `nodes` and `edges`: only the looks that occur, in legend order.
 * types: shape and icon; colors: colour keys (with what they mean on an agent); lines: edge
 * kinds with a sample edge for edgeLook; working: whether a shown agent pulses (`working`: keys).
 */
export function legendModel(nodes, edges, working = new Set()) {
  const types = new Map()
  const colors = new Map()
  for (const node of nodes) {
    const look = lookOf(node)
    if (!types.has(look.id)) types.set(look.id, { ...look, sample: node })
    const key = colorKey(node)
    const entry = colors.get(key) ?? { id: key, label: COLOR_KEYS.find(([k]) => k === key)?.[1] ?? key, note: '' }
    if (AGENT_KINDS.has(node.kind) && AGENT_NOTES[key]) entry.note = AGENT_NOTES[key]
    colors.set(key, entry)
  }
  const lines = new Map()
  for (const edge of edges) {
    const id = edgeKind(edge)
    if (!lines.has(id)) lines.set(id, { id, label: EDGE_KINDS.find((k) => k.id === id).label, sample: edge })
  }
  return {
    types: [...types.values()].sort(byOrder(LOOK_ORDER)),
    colors: [...colors.values()].sort(byOrder(COLOR_KEYS.map(([k]) => k))),
    lines: [...lines.values()].sort(byOrder(EDGE_KINDS.map((k) => k.id))),
    working: nodes.some((n) => working.has(n.key))
  }
}
