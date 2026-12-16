// Getting the snapshot from the worker and indexing it for the panel: pages, wikilink targets,
// and each note's links to its neighbours (for the note view).

export const LONG = { timeoutMs: 120_000 }

/** Every page of the snapshot `status` names; throws `conflict` when it changed meanwhile. */
export async function fetchAll(api, status) {
  const nodes = []
  const edges = []
  for (let page = 0; page < status.pages; page++) {
    const answer = await api.plugin.request('tram.page', { page, generated: status.generated }, LONG)
    nodes.push(...answer.nodes)
    edges.push(...answer.edges)
  }
  return { nodes, edges }
}

/** byBase: wikilink target (key or file basename) → key; links: key → [{ key, type, incoming, title }]. */
export function linkIndex(nodes, edges) {
  const byKey = new Map(nodes.map((n) => [n.key, n]))
  const byBase = new Map()
  for (const n of nodes) {
    byBase.set(n.key, n.key)
    const base = n.path.split('/').pop().replace(/\.md$/, '')
    if (!byBase.has(base)) byBase.set(base, n.key)
  }
  const links = new Map()
  const add = (from, to, type, incoming) => {
    const node = byKey.get(to)
    if (!node) return
    if (!links.has(from)) links.set(from, [])
    links.get(from).push({ key: to, type, incoming, title: node.title || to })
  }
  for (const e of edges) {
    add(e.source, e.target, e.type, false)
    add(e.target, e.source, e.type, true)
  }
  return { byKey, byBase, links }
}

/** Search over titles and keys: titles that start with the query first. */
export function searchNodes(nodes, query, keep, limit = 12) {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const hits = []
  for (const node of nodes) {
    if (!keep(node)) continue
    const rank = matchRank(node, q)
    if (rank >= 0) hits.push({ node, rank })
  }
  hits.sort((a, b) => a.rank - b.rank || a.node.title.localeCompare(b.node.title))
  return hits.slice(0, limit).map(({ node }) => ({ key: node.key, kind: node.kind, type: node.type, title: node.title }))
}

/** How well a node matches a lower-case query: 0 title starts with it, 1 title has it, 2 key has it, -1 no match. */
export function matchRank(node, q) {
  const at = String(node.title ?? '').toLowerCase().indexOf(q)
  if (at >= 0) return at === 0 ? 0 : 1
  return String(node.key).toLowerCase().includes(q) ? 2 : -1
}
