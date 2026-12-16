// Mirrors docs/graph-contract.md (`tram.graph/1.x`, reserved `tram.graph/2`), the JSON `tm export graph` prints.
// TaskMem owns the vocabulary; keep this file in step with the doc.

/** The newest /1 minor this reader knows the fields of (1.1 added `host`, 1.2 memory `health`, 1.3 task claims,
 * 1.4 `producer.os` and `producer.agents`); any 1.x parses. */
export const CONTRACT = 'tram.graph/1.4'
/** Graph contract majors this reader understands (design: TaskMem docs/vault-upgrade-design.md §4.3). */
export const SUPPORTED_MAJORS = [1, 2] as const

export type MemoryKind = 'realm' | 'core' | 'trunk' | 'branch' | 'fact' | 'summary' | 'tsummary'
export type SessionKind = 'session' | 'sub'
export type TaskKind = 'project' | 'wave' | 'task'
export type NodeKind = MemoryKind | SessionKind | TaskKind

export type GraphNode = {
  key: string
  kind: NodeKind | string
  state: string
  realm: string | null
  title: string
  path: string
  created: string | null
  updated: string | null
  archived: boolean
  tree_parent: string | null
  depth: number
  order: number
  role?: 'branch' | 'leaf'
  progress?: number
  priority?: string
  size?: string
  type?: string
  ai?: string
  client?: string
  /** Sessions and subs (1.1): the machine the agent runs on. */
  host?: string
  heartbeat?: string
  /** Sessions and subs: the AI client's session id; matches Orca's agent `sessionId`. */
  session_id?: string
  /** Sessions and subs: when the session ended; absent while live. */
  ended?: string
  /** Subs: the sub-agent type. */
  agent_type?: string
  /** Active facts (1.2): what `tm memory health` found; absent when nothing. */
  health?: HealthProblem[]
  /** Sessions and subs (1.3): when the node's task claim lease ends; tasks: the latest lease end of its holders. */
  lease_until?: string
  /** Tasks (1.3): the session or sub node whose claim stands. */
  holder?: string
  /** Tasks (1.3): every live holder, when more than one (a sub-agent sharing, or a double claim). */
  holders?: string[]
  /** Tasks (1.3): the holders' newest heartbeat. */
  holder_active?: string
  /** Tasks (1.3): when a handoff reservation (`tm task reserve`) expires. */
  reserved_until?: string
}

/** One memory health problem (1.2). Codes: dead_link, missing_path, superseded_ref, duplicate, closed_target;
 * a reader shows an unknown code as is. */
export type HealthProblem = { code: string; severity: 'warning' | 'info' | string; target: string; detail: string }

/** `stats.health` (1.2): present when the export ran the memory health check. */
export type HealthStats = {
  facts: number
  flagged: number
  problems: number
  by_code: Record<string, number>
  unchecked_paths: number
}

export type GraphEdge = {
  source: string
  target: string
  type: string
  tree: boolean
}

/** One agent setup check (1.4): statuses and closed enums only, never paths. `fix` names a step (an id from
 * TaskMem's fixed table) and is present only when status is missing or outdated. */
export type AgentCheck = { id: string; status: 'ok' | 'missing' | 'outdated' | 'unknown' | 'n/a' | string; detail?: string; fix?: string }

/** One AI client on the producing host (1.4): why it is listed (`cli`, `config`, `hooks_seen`, `sessions`), its
 * newest hook activity there, and its checks. */
export type AgentEntry = { client: string; detected: string[]; last_seen: string | null; checks: AgentCheck[] }

/** Who made the document; `host` (1.1) is the machine the vault was read on; `tool_lease_hook` (optional, later 1.3
 * producers): whether that host's Claude Code settings have TaskMem's PreToolUse hook, null when unreadable;
 * `os` and `agents` (1.4): that host's OS and its agent setup checks (absent: older TaskMem; null: the check failed). */
export type Producer = {
  taskmem?: string; contract?: string; vault_version?: number | null; host?: string; tool_lease_hook?: boolean | null
  os?: string; agents?: AgentEntry[] | null
}

export type GraphDoc = {
  contract: string
  producer?: Producer
  generated: string
  scope: { realms: string[] | null; archived: boolean }
  realms: string[]
  nodes: GraphNode[]
  edges: GraphEdge[]
  stats: { nodes: number; edges: number; unresolved: number; ms: number; health?: HealthStats }
  warnings: { code: string; path: string }[]
}

/** `tram.graph/<major>[.<minor>]` → its numbers; null for anything else. */
export function parseContract(value: unknown): { major: number; minor: number } | null {
  const m = typeof value === 'string' ? /^tram\.graph\/(\d+)(?:\.(\d+))?$/.exec(value) : null
  return m ? { major: Number(m[1]), minor: Number(m[2] ?? 0) } : null
}

function versionError(contract: unknown): string | null {
  const v = parseContract(contract)
  const range = `tram.graph/${SUPPORTED_MAJORS[0]}-${SUPPORTED_MAJORS[SUPPORTED_MAJORS.length - 1]}`
  if (!v) return `unsupported contract: ${String(contract)}`
  if (v.major > SUPPORTED_MAJORS[SUPPORTED_MAJORS.length - 1]) {
    return `this vault's graph export is ${String(contract)}, newer than this TRAM Kit reads (${range}): update TRAM Kit`
  }
  if (!(SUPPORTED_MAJORS as readonly number[]).includes(v.major)) {
    return `this vault's graph export is ${String(contract)}, older than this TRAM Kit reads (${range}): update TaskMem`
  }
  return null
}

/** tram.graph/2 may leave out scope, stats and warnings: fill them so the rest of the plugin sees one shape. */
function normalize(doc: Partial<GraphDoc> & Pick<GraphDoc, 'contract' | 'nodes' | 'edges'>): GraphDoc {
  const realms = Array.isArray(doc.realms) ? doc.realms
    : [...new Set(doc.nodes.map((n) => n.realm).filter((r): r is string => typeof r === 'string'))].sort()
  return {
    ...doc,
    generated: typeof doc.generated === 'string' ? doc.generated : '',
    scope: doc.scope ?? { realms: null, archived: false },
    realms,
    stats: doc.stats ?? { nodes: doc.nodes.length, edges: doc.edges.length, unresolved: 0, ms: 0 },
    warnings: Array.isArray(doc.warnings) ? doc.warnings : [],
  }
}

/** Throws when `value` is not a tram.graph document this reader supports (majors 1 and 2); returns it typed,
 * with the blocks /2 may omit filled in. Unknown fields and minor versions are ignored. */
export function checkDoc(value: unknown): GraphDoc {
  const doc = value as Partial<GraphDoc> | null
  if (!doc || typeof doc !== 'object') throw new Error('export printed no JSON object')
  const problem = versionError(doc.contract)
  if (problem) throw new Error(problem)
  if (!Array.isArray(doc.nodes) || !Array.isArray(doc.edges)) throw new Error('export has no nodes or edges')
  return normalize(doc as Partial<GraphDoc> & Pick<GraphDoc, 'contract' | 'nodes' | 'edges'>)
}
