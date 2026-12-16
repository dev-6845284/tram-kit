// Copy brief in demo mode: a synthetic brief laid out like TaskMem's `tm task brief` (same sections,
// same TaskMem lines), made from the demo graph alone. Nothing is run or read. The browser harness
// bundles this file with demo.ts (tools/serve-harness.mjs).
import type { GraphDoc, GraphNode } from '../contract'
import { DEMO_REALM } from './demo'

const FINISHED = new Set(['done', 'cancelled'])

/** The TaskMem section, worded as TaskMem's task_brief writes it (taskmem core/ops/task.py _session_lines). */
export function sessionLines(taskId: string, title: string, realm: string): string[] {
  const query = (title.split(/ [-–] /)[0].trim() || title).replace(/"/g, "'")
  return ['## TaskMem',
    `Attach before you change anything: \`session_attach(node=<your node id>, task_id="${taskId}")\` ` +
    '(your node id is injected at start). TASK LOCK: the call fails with E_CONFLICT while another node ' +
    'holds the task; a sub-agent of the holding session retries with `shared=true`; use `force=true` only ' +
    'when told to take the task over.',
    `Recall first: \`memory_recall(realm="${realm}", query="${query}")\`; write lessons to realm \`${realm}\`.`,
    'Pass `node=<your node id>` on `task_update` (progress_md / findings_md), `memory_add` and `task_done`. ' +
    'Record durable lessons with `memory_add`; finish with `task_done(task_id, summary_md)`.']
}

function section(heading: string, items: string[]): string[] {
  return items.length ? [`## ${heading}`, ...items, ''] : []
}

function chainOf(node: GraphNode, byKey: Map<string, GraphNode>): GraphNode[] {
  const chain: GraphNode[] = []
  for (let at = byKey.get(node.tree_parent ?? ''); at && at.kind !== 'realm'; at = byKey.get(at.tree_parent ?? '')) chain.unshift(at)
  return chain.filter((n) => n.kind === 'project' || n.kind === 'wave')
}

/** The demo brief of task `node` (a node of the demo graph `doc`). */
export function demoBrief(node: GraphNode, doc: GraphDoc): string {
  const byKey = new Map(doc.nodes.map((n) => [n.key, n]))
  const tasks = doc.nodes.filter((n) => n.kind === 'task')
  const what = node.title.split(' - ')[1] ?? node.title
  const chain = chainOf(node, byKey)
  const where = chain.length ? ` · project ${chain.map((n) => n.title).join(' / ')}` : ''
  const open = tasks.filter((t) => t.tree_parent === node.key && !FINISHED.has(t.state)).map((t) => `- ${t.title} (${t.state}, \`${t.key}\`)`)
  const siblings = tasks.filter((t) => t.tree_parent === node.tree_parent && t.key !== node.key && t.role === node.role)
    .map((t) => `- ${t.title} (${t.state})`)
  const deps = doc.edges.filter((e) => e.type === 'dependencies' && e.source === node.key).map((e) => byKey.get(e.target))
    .filter((t): t is GraphNode => Boolean(t)).flatMap((t) => [`### ${t.title} (${t.state})`, 'No summary yet (demo data).'])
  const facts = doc.nodes.filter((n) => n.kind === 'fact').slice(0, 3).map((f) => `- [fact] ${f.title} (\`${f.key}\`)`)
  const lines = [
    '> **Demo data.** This brief is synthetic, made by TRAM Kit for the demo; in a vault TRAM copies TaskMem\'s own `tm task brief`.', '',
    `# Brief: ${node.title}`, '', `Task id \`${node.key}\`${where}`, '', '## Goal', `${node.title}.`, '',
    '## Deliverable', `${what.charAt(0).toUpperCase()}${what.slice(1)}.`, '', '## Acceptance', 'Works on the demo data; its page test passes.', '',
    ...(node.size ? ['## Scope', `Size ${node.size}.`, ''] : []),
    ...section('Open subtasks', open), ...section('Out of scope (sibling tasks)', siblings), ...section('Dependencies (summary first)', deps),
    ...section(`Memory (realm ${DEMO_REALM})`, [...facts, 'Read a hit with taskmem memory_get(id) when you need the detail.']),
    ...sessionLines(node.key, node.title, DEMO_REALM)
  ]
  return `${lines.join('\n')}\n`
}
