// Writes test/fixtures/graph.json: a synthetic tram.graph/1.2 document (no real vault data) for
// tests and the browser harness. Deterministic: same output every run. Hosts are synthetic too:
// the vault is read on host-a; agents run on host-a or host-b; beta's idle session has no host (older hooks).
// Usage: node tools/make-fixture.mjs [nodes-scale]
import { writeFileSync, mkdirSync } from 'node:fs'

const scale = Number(process.argv[2] ?? 1)
let seed = 7
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
const pick = (list) => list[Math.floor(rand() * list.length)]
const WORDS = ['alpha', 'river', 'stone', 'cedar', 'ember', 'harbor', 'lumen', 'quartz', 'meadow', 'orbit',
  'signal', 'vector', 'canvas', 'ledger', 'pilot', 'summit', 'thread', 'beacon', 'delta', 'prism']
const title = (n) => Array.from({ length: n }, () => pick(WORDS)).join(' ')
const id6 = () => Math.floor(rand() * 2 ** 30).toString(32).padStart(6, 'a').slice(0, 6)

/** The synthetic machine each live session's agent runs on (tram.graph/1.1 `host`). */
const HOSTS = ['host-a', 'host-b']
const nodes = []
const edges = []
const add = (node, parentEdgeType) => {
  const parent = node.tree_parent ? nodes.find((n) => n.key === node.tree_parent) : null
  nodes.push({ created: '2026-12-01', updated: '2026-12-10', archived: false, depth: parent ? parent.depth + 1 : 0,
    order: 0, ...node })
  if (parent && parentEdgeType) edges.push({ source: node.key, target: parent.key, type: parentEdgeType, tree: true })
  return node.key
}

for (const realm of ['alpha', 'beta', 'global']) {
  const rk = add({ key: `realm-${realm}-${id6()}`, kind: 'realm', state: 'active', realm, title: `Realm ${realm}`,
    path: `TaskMem/${realm}/realm-${realm}.md`, tree_parent: null })
  const ck = add({ key: `core-memory-${realm}-${id6()}`, kind: 'core', state: 'active', realm,
    title: `Memory ${realm}`, path: `TaskMem/${realm}/Memory/core.md`, tree_parent: rk }, 'up')
  const facts = []
  for (let t = 0; t < 3 * scale; t++) {
    const tk = add({ key: `trunk-${realm}-${t}-${id6()}`, kind: 'trunk', state: 'active', realm, title: title(2),
      path: `TaskMem/${realm}/Memory/trunk-${t}.md`, tree_parent: ck }, 'up')
    for (let b = 0; b < 3; b++) {
      const bk = add({ key: `branch-${realm}-${t}-${b}-${id6()}`, kind: 'branch', state: 'active', realm,
        title: title(2), path: `TaskMem/${realm}/Memory/branch-${t}-${b}.md`, tree_parent: tk }, 'up')
      for (let f = 0; f < 4 + Math.floor(rand() * 6); f++) {
        const roll = rand()
        const state = roll < 0.12 ? 'superseded' : roll < 0.2 ? 'archived' : 'active'
        const fk = add({ key: `fact-${realm}-${t}-${b}-${f}-${id6()}`, kind: 'fact', state, realm, title: title(5), archived: state === 'archived',
          path: `TaskMem/${realm}/Memory/fact-${t}-${b}-${f}.md`, tree_parent: bk, type: pick(['project', 'feedback', 'reference']) }, 'up')
        if (state === 'superseded' && facts.length) edges.push({ source: pick(facts), target: fk, type: 'supersedes', tree: false })
        facts.push(fk)
      }
      if (rand() < 0.4) add({ key: `sum-${realm}-${t}-${b}-${id6()}`, kind: 'summary', state: 'active', realm,
        title: `Summary ${title(2)}`, path: `TaskMem/${realm}/Summaries/sum-${t}-${b}.md`, tree_parent: bk }, 'up')
    }
  }
  if (realm === 'global') continue
  const pk = add({ key: `pm:proj${realm}${id6()}`, kind: 'project', state: 'active', realm, title: `Project ${realm}`,
    path: `Projects/Project ${realm}/Project ${realm}.md`, tree_parent: rk })
  edges.push({ source: rk, target: pk, type: 'task_cores', tree: true })
  let prev = pk
  const tasks = []
  for (let w = 0; w < 3 * scale; w++) {
    const wk = add({ key: `pm:wave${realm}${w}${id6()}`, kind: 'wave', state: w < 2 ? 'archived' : 'active', archived: w < 2, realm,
      title: `W0${w} ${title(2)}`, path: `Projects/Project ${realm}/W0${w}/W0${w}.md`, tree_parent: prev }, 'parent')
    prev = wk
    for (let k = 0; k < 3 + Math.floor(rand() * 4); k++) {
      const status = w < 2 ? 'done' : pick(['todo', 'in-progress', 'done', 'todo', 'cancelled'])
      const tk = add({ key: `pm:task${realm}${w}${k}${id6()}`, kind: 'task', state: status, realm, role: 'branch',
        title: `${pick(WORDS).toUpperCase()} ${pick(WORDS).toUpperCase()} - ${title(4)}`, order: k,
        path: `Projects/Project ${realm}/W0${w}/_tasks/task-${w}-${k}.md`, tree_parent: wk, progress: status === 'done' ? 100 : 30,
        size: rand() < 0.7 ? pick(['S', 'M', 'L']) : undefined, priority: ['high', 'medium', 'low'][k % 3] }, 'projectId')
      tasks.push(tk)
      for (let s = 0; s < Math.floor(rand() * 4); s++) {
        add({ key: `pm:sub${realm}${w}${k}${s}${id6()}`, kind: 'task', state: status === 'done' ? 'done' : pick(['todo', 'done']),
          realm, role: 'leaf', title: `${pick(['P', 'B1', 'B2', 'V', 'R'])} ${title(3)}`, order: s,
          path: `Projects/Project ${realm}/W0${w}/_tasks/sub-${w}-${k}-${s}.md`, tree_parent: tk, size: 'S' }, 'parentId')
      }
      if (tasks.length > 2 && rand() < 0.25) edges.push({ source: tk, target: tasks[tasks.length - 2], type: 'dependencies', tree: false })
    }
  }
  const live = tasks.slice(-2)
  live.forEach((tk, i) => {
    const sk = add({ key: `ses-claude-${realm}-${i}-${id6()}`, kind: 'session', state: 'live', realm, ai: 'claude',
      client: 'claude-code', title: `claude session ${i}`, path: `TaskMem/${realm}/Sessions/ses-${i}.md`, tree_parent: tk,
      host: HOSTS[i], heartbeat: '2026-12-11T10:00:00Z', session_id: `sess-${realm}-${i}` })
    edges.push({ source: sk, target: tk, type: 'task', tree: true })
    edges.push({ source: sk, target: rk, type: 'up', tree: false })
    add({ key: `sub-claude-${realm}-${i}-${id6()}`, kind: 'sub', state: 'live', realm, ai: 'claude', client: 'claude-code',
      title: `sub-agent ${i}`, path: `TaskMem/${realm}/Sessions/sub-${i}.md`, tree_parent: sk, host: HOSTS[i], session_id: `sess-${realm}-${i}`,
      agent_type: 'general-purpose' }, 'up')
  })
  const idle = add({ key: `ses-claude-${realm}-idle-${id6()}`, kind: 'session', state: 'live', realm, ai: 'claude', client: 'claude-code',
    title: 'claude session idle', path: `TaskMem/${realm}/Sessions/ses-idle.md`, tree_parent: rk, heartbeat: '2026-12-11T10:00:00Z',
    session_id: `sess-${realm}-idle`, ...(realm === 'alpha' ? { host: HOSTS[1] } : {}) })
  edges.push({ source: idle, target: rk, type: 'up', tree: false })
}

const health = flagHealth(nodes)
const doc = {
  contract: 'tram.graph/1.2',
  producer: { taskmem: '0.0.0', contract: 'taskmem.contract/1.1', vault_version: 1, host: HOSTS[0] },
  generated: '2026-12-11T10:00:00Z',
  scope: { realms: null, archived: false },
  realms: ['alpha', 'beta', 'global'],
  nodes,
  edges,
  stats: { nodes: nodes.length, edges: edges.length, unresolved: 0, ms: 12, health },
  warnings: [],
}
/**
 * Memory health (1.2): every 7th active fact gets a synthetic problem, cycling through the codes; no random
 * draws, so the rest of the fixture stays the same as before 1.2.
 */
function flagHealth(all) {
  const PROBLEMS = [
    (n) => ({ code: 'dead_link', severity: 'warning', target: 'Old plan', detail: 'links to Old plan, which is no note in the vault' }),
    (n) => ({ code: 'missing_path', severity: 'warning', target: `/home/demo/${n.realm}/notes.txt`, detail: `path /home/demo/${n.realm}/notes.txt does not exist on this machine` }),
    (n, facts) => ({ code: 'superseded_ref', severity: 'warning', target: facts[0].key, detail: `cites ${facts[0].key}, which is superseded` }),
    (n) => ({ code: 'closed_target', severity: 'info', target: 'pm:done', detail: "links to task 'ORBIT LEDGER', which is done" }),
    (n, facts, i) => ({ code: 'duplicate', severity: 'warning', target: facts[(i + 1) % facts.length].key, detail: `same title as ${facts[(i + 1) % facts.length].key}` })
  ]
  const facts = all.filter((n) => n.kind === 'fact' && n.state === 'active')
  const byCode = {}
  let flagged = 0
  facts.forEach((n, i) => {
    if (i % 7 !== 3) return
    const make = PROBLEMS[(i - 3) / 7 % PROBLEMS.length]
    n.health = [make(n, facts, i)]
    if (i % 14 === 3 && make !== PROBLEMS[3]) n.health.push(PROBLEMS[3](n, facts, i))   // some have two
    flagged++
    for (const p of n.health) byCode[p.code] = (byCode[p.code] ?? 0) + 1
  })
  const problems = Object.values(byCode).reduce((a, b) => a + b, 0)
  return { facts: facts.length, flagged, problems, by_code: byCode, unchecked_paths: 2 }
}

mkdirSync(new URL('../test/fixtures/', import.meta.url), { recursive: true })
const out = new URL(`../test/fixtures/graph${scale === 1 ? '' : `-x${scale}`}.json`, import.meta.url)
writeFileSync(out, JSON.stringify(doc, null, 1) + '\n')
console.log(`${out.pathname}: ${nodes.length} nodes, ${edges.length} edges`)
