// Demo mode: a small synthetic TaskMem graph made at runtime, for trying TRAM Kit before TaskMem is
// set up. No file, program or host is involved: the graph is built here from fixed lists, every key
// starts with `demo-` and the realm is `demo`, so it can never be taken for (or mixed with) a vault.
// The browser harness bundles this file too (tools/serve-harness.mjs).
import type { AgentEntry, GraphDoc, GraphEdge, GraphNode, HealthProblem, HealthStats } from '../contract'

/** Storage key (storage:own) that remembers the demo is on. */
export const DEMO_KEY = 'demo.on'
export const DEMO_REALM = 'demo'
/** Orca agent states for the demo's sessions: one works (the panel pulses it), one waits for you. */
export const DEMO_AGENTS: Record<string, 'working' | 'waiting'> = { 'demo-sess-1': 'working', 'demo-sess-2': 'waiting' }

const PROJECT = 'Recipe app'
/** Waves of the demo project: [title, archived, tasks [codename - description, status]]. */
const WAVES: [string, boolean, [string, string][]][] = [
  ['W1 First version', true, [['SIGN IN - email and password sign-in page', 'done'], ['RECIPE LIST - list and search recipes', 'done'],
    ['PHOTO UPLOAD - attach a photo to a recipe', 'done']]],
  ['W2 Sharing', false, [['SHARE LINK - share a recipe by link', 'in-progress'], ['SHOPPING LIST - turn a recipe into a list', 'in-progress'],
    ['DARK MODE - follow the system colour scheme', 'todo'], ['OFFLINE - read saved recipes without network', 'todo'],
    ['PRINT VIEW - one recipe per page', 'cancelled']]],
  ['W3 Polish', false, [['SPEED UP - faster first page load', 'todo'], ['A11Y PASS - keyboard and screen reader check', 'todo']]]
]
/** Memory: trunk → branches → facts. */
const MEMORY: [string, [string, string[]][]][] = [
  ['Decisions', [['Stack', ['The app uses SQLite on the server and plain fetch in the browser', 'Photos are stored as files, not in the database']],
    ['Conventions', ['Every page has a test that loads it with an empty database', 'Commit messages start with the task codename']]]],
  ['Lessons', [['Bugs seen', ['Search was slow until the title column got an index', 'Safari needs the share sheet called from a click']],
    ['Feedback', ['The user prefers short status updates with links', 'Ask before adding a new dependency']]]]
]

/** Memory health problems (tram.graph/1.2) on demo facts, so the Health tab has something to show. */
const HEALTH: Record<string, HealthProblem[]> = {
  'demo-fact-0-1-1': [{ code: 'closed_target', severity: 'info', target: 'demo-task-0-1', detail: "links to task 'RECIPE LIST', which is done" }],
  'demo-fact-1-0-0': [{ code: 'missing_path', severity: 'warning', target: '/srv/recipes/schema.sql',
    detail: 'path /srv/recipes/schema.sql does not exist on this machine' }]
}

const SUBTASKS = ['Plan', 'Build', 'Test']

type Builder = { nodes: GraphNode[]; edges: GraphEdge[]; add(node: Partial<GraphNode> & Pick<GraphNode, 'key' | 'kind' | 'title'>, edge?: string): string }

function builder(day: string): Builder {
  const nodes: GraphNode[] = []
  const edges: GraphEdge[] = []
  const add: Builder['add'] = (node, edge) => {
    const parent = node.tree_parent ? nodes.find((n) => n.key === node.tree_parent) : undefined
    nodes.push({ state: 'active', realm: DEMO_REALM, path: `Demo/${node.key}.md`, created: day, updated: day, archived: false,
      tree_parent: null, depth: parent ? parent.depth + 1 : 0, order: nodes.length, ...node })
    if (parent && edge) edges.push({ source: node.key, target: parent.key, type: edge, tree: true })
    return node.key
  }
  return { nodes, edges, add }
}

function addMemory(b: Builder, realm: string): void {
  const core = b.add({ key: 'demo-core', kind: 'core', title: 'Memory of the demo realm', tree_parent: realm }, 'up')
  MEMORY.forEach(([trunk, branches], t) => {
    const tk = b.add({ key: `demo-trunk-${t}`, kind: 'trunk', title: trunk, tree_parent: core }, 'up')
    branches.forEach(([branch, facts], r) => {
      const bk = b.add({ key: `demo-branch-${t}-${r}`, kind: 'branch', title: branch, tree_parent: tk }, 'up')
      facts.forEach((fact, f) => {
        const key = `demo-fact-${t}-${r}-${f}`
        b.add({ key, kind: 'fact', title: fact, tree_parent: bk, type: t === 0 ? 'project' : 'feedback', ...(HEALTH[key] ? { health: HEALTH[key] } : {}) }, 'up')
      })
    })
  })
  const sum = b.add({ key: 'demo-summary-0', kind: 'summary', title: 'Summary: how the recipe app is built', tree_parent: 'demo-branch-0-0' }, 'up')
  for (const fact of ['demo-fact-0-0-0', 'demo-fact-0-0-1']) b.edges.push({ source: sum, target: fact, type: 'covers', tree: false })
}

function addTasks(b: Builder, project: string): string[] {
  const tasks: string[] = []
  let parent = project
  WAVES.forEach(([wave, archived, list], w) => {
    const wk = b.add({ key: `demo-wave-${w}`, kind: 'wave', title: wave, state: archived ? 'archived' : 'active', archived, tree_parent: parent }, 'parent')
    parent = wk
    list.forEach(([title, status], k) => {
      const tk = b.add({ key: `demo-task-${w}-${k}`, kind: 'task', title, state: status, role: 'branch', tree_parent: wk, order: k,
        progress: status === 'done' ? 100 : status === 'in-progress' ? 40 : 0, priority: ['high', 'medium', 'low'][k % 3], size: ['S', 'M', 'L'][(w + k) % 3] }, 'projectId')
      tasks.push(tk)
      if (status !== 'in-progress') return
      SUBTASKS.forEach((sub, s) => b.add({ key: `demo-sub-${w}-${k}-${s}`, kind: 'task', title: `${sub}: ${title.split(' - ')[1]}`,
        state: s === 0 ? 'done' : 'todo', role: 'leaf', tree_parent: tk, order: s, size: 'S' }, 'parentId'))
    })
  })
  b.edges.push({ source: 'demo-task-1-1', target: 'demo-task-0-1', type: 'dependencies', tree: false })
  return tasks
}

function addSessions(b: Builder, realm: string): void {
  const [task1, task2] = ['demo-task-1-0', 'demo-task-1-1']
  Object.keys(DEMO_AGENTS).forEach((sessionId, i) => {
    const task = i === 0 ? task1 : task2
    const sk = b.add({ key: `demo-session-${i + 1}`, kind: 'session', state: 'live', title: `Agent session ${i + 1}`, tree_parent: task,
      ai: 'claude', client: 'demo', host: 'demo-computer', session_id: sessionId })
    b.edges.push({ source: sk, target: task, type: 'task', tree: true }, { source: sk, target: realm, type: 'up', tree: false })
    if (i === 0) b.add({ key: 'demo-sub-agent-1', kind: 'sub', state: 'live', title: 'Sub-agent: run the tests', tree_parent: sk,
      ai: 'claude', client: 'demo', host: 'demo-computer', session_id: sessionId, agent_type: 'tester' }, 'up')
  })
}

/** Task claims (tram.graph/1.3): session 1 and its sub-agent hold the first task, session 2 the second; one
 * planned task is reserved for a handoff. Times follow `now`, so the note reads "active 3 min ago". */
function addClaims(b: Builder, now: Date): void {
  const at = (min: number) => new Date(now.getTime() + min * 60000).toISOString().replace(/\.\d{3}Z$/, 'Z')
  const set = (key: string, fields: Partial<GraphNode>) => Object.assign(b.nodes.find((n) => n.key === key) ?? {}, fields)
  set('demo-session-1', { heartbeat: at(-3), lease_until: at(27) })
  set('demo-sub-agent-1', { heartbeat: at(-1), lease_until: at(29) })
  set('demo-session-2', { heartbeat: at(-12), lease_until: at(108) })
  set('demo-task-1-0', { holder: 'demo-session-1', holders: ['demo-session-1', 'demo-sub-agent-1'], holder_active: at(-1), lease_until: at(29) })
  set('demo-task-1-1', { holder: 'demo-session-2', holder_active: at(-12), lease_until: at(108) })
  set('demo-task-1-2', { reserved_until: at(8) })
}

function healthStats(nodes: GraphNode[]): HealthStats {
  const problems = nodes.flatMap((n) => n.health ?? [])
  const by_code: Record<string, number> = {}
  for (const p of problems) by_code[p.code] = (by_code[p.code] ?? 0) + 1
  return { facts: nodes.filter((n) => n.kind === 'fact').length, flagged: nodes.filter((n) => n.health?.length).length,
    problems: problems.length, by_code, unchecked_paths: 0 }
}

/** Agent setup (tram.graph/1.4): Claude Code is ready; Codex has 2 steps left (its hooks point at a tm that is gone,
 * and they are not trusted yet), so the Health tab's Setup section shows both kinds of row. */
function demoAgents(now: Date): AgentEntry[] {
  const at = (min: number) => new Date(now.getTime() + min * 60000).toISOString().replace(/\.\d{3}Z$/, 'Z')
  return [
    { client: 'claude-code', detected: ['cli', 'config', 'hooks_seen'], last_seen: at(-3), checks: [
      { id: 'mcp', status: 'ok' }, { id: 'hooks', status: 'ok' }, { id: 'hook_trust', status: 'n/a' },
      { id: 'skill', status: 'ok', detail: 'linked' }, { id: 'tool_lease', status: 'ok' }] },
    { client: 'codex', detected: ['cli', 'config'], last_seen: at(-2 * 24 * 60), checks: [
      { id: 'mcp', status: 'ok' }, { id: 'hooks', status: 'outdated', detail: 'tm_missing', fix: 'codex.hooks' },
      { id: 'hook_trust', status: 'missing', detail: 'untrusted', fix: 'codex.trust' },
      { id: 'skill', status: 'ok', detail: 'linked' }, { id: 'tool_lease', status: 'ok' }] }
  ]
}

/** The harness (dev/mock-orca.js) builds the demo status from /demo.js, as the worker does. */
export { agentsState } from './agents'

/** The demo graph (tram.graph/1.4), the same every time except `generated` and the claim and agent times (`now`). */
export function demoGraph(now = new Date()): GraphDoc {
  const day = now.toISOString().slice(0, 10)
  const b = builder(day)
  const realm = b.add({ key: 'demo-realm', kind: 'realm', title: 'Demo realm', tree_parent: null })
  addMemory(b, realm)
  const project = b.add({ key: 'demo-project', kind: 'project', title: PROJECT, tree_parent: realm })
  b.edges.push({ source: realm, target: project, type: 'task_cores', tree: true })
  addTasks(b, project)
  addSessions(b, realm)
  addClaims(b, now)
  return {
    contract: 'tram.graph/1.4',
    producer: { taskmem: 'demo', contract: 'taskmem.contract/1.4', vault_version: 1, host: 'demo-computer', tool_lease_hook: true, os: 'linux', agents: demoAgents(now) },
    generated: now.toISOString(), scope: { realms: null, archived: true }, realms: [DEMO_REALM], nodes: b.nodes, edges: b.edges,
    stats: { nodes: b.nodes.length, edges: b.edges.length, unresolved: 0, ms: 0, health: healthStats(b.nodes) }, warnings: []
  }
}

const KIND_TEXT: Record<string, string> = {
  task: 'In TaskMem a task is a Markdown note with a status, progress and a summary agents append when they finish.',
  wave: 'A wave groups the tasks of one kind of work, so a project reads as a short list of steps.',
  fact: 'A fact is something an agent learned and wrote down so the next session does not have to find it again.',
  session: 'A session node is an AI agent at work: it attaches to the task it works on, so you see who does what.',
  sub: 'A sub-agent is a helper a session started; it shares its parent\'s task.'
}

/** A demo note's text: says plainly that it is demo data and what the real note would hold. */
export function demoNote(node: GraphNode): { body: string; front: string; truncated: boolean } {
  const about = KIND_TEXT[node.kind] ?? 'In a real vault this note would hold what agents wrote about it.'
  const body = `> **Demo data.** This note is synthetic, made by TRAM Kit for the demo. It is not from a TaskMem vault.\n\n# ${node.title}\n\n${about}\n\n` +
    'Leave the demo with **Leave demo** in the header to set up TaskMem.'
  return { body, front: `kind: ${node.kind}\nstate: ${node.state}\ndemo: true`, truncated: false }
}
