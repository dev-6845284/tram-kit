// Which Orca workspace a TaskMem task's or agent's AI session runs in, by name, read-only
// (`workspace:read`, `agent:read`): the panel shows it as "Workspace: <name>" with a copy button.
// TRAM Kit does not open anything in Orca (no `workspace:write`); Orca's Tasks view is the
// declarative palette command "TRAM: Open Orca Tasks" (orca-plugin.json).
//
// Mapping: a TaskMem session node's `session_id` is Orca's agent `sessionId`. OrcaContext learns
// each session's workspace from `agent.status.changed` (`workspaceListId`), from `agents.list` of
// the focused workspace, and once at start from `agents.list` per workspace (scanAgents, host API
// 1.10). The panel only ever gets session id -> workspace name; ids (which hold paths) stay here.

/** The slice of the host this module uses (OrcaContext's ContextHost has it). */
export type LinkHost = {
  has?(method: string): boolean
  call(method: string, params?: unknown): Promise<unknown>
  /** Host API minor (`orca.api.minor`); unknown means too old for the per-workspace scan. */
  minor?: number
}

/** A known agent session: its workspace id and when Orca last told us about it. */
export type SessionPlace = { workspace: string | null; at: number }

/** Workspaces with agent terminals the start scan lists, at most. */
export const SCAN_LIMIT = 25

/** Session id -> workspace name, for the panel; only sessions whose workspace and its name are known. */
export function workspaceNames(
  places: ReadonlyMap<string, SessionPlace>, names: ReadonlyMap<string, string>, ttlMs: number, now = Date.now()
): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [id, place] of places) {
    const name = place.workspace && now - place.at < ttlMs ? names.get(place.workspace) : undefined
    if (name) out[id] = name
  }
  return out
}

type ScanRow = { id: string; name: string; status?: { terminalCount?: number } }
type ScanAgent = { sessionId?: string | null; state: string; agent?: string | null; stateStartedAt?: number }

/**
 * Lists the agents of each workspace that has terminals (host API 1.10: `agents.list` takes a
 * `workspaceId`), so tasks of agents in workspaces not focused since the worker started link too.
 * `record` gets each agent with its workspace id; returns how many workspaces were listed.
 */
export async function scanAgents(
  host: LinkHost, names: Map<string, string>, record: (workspace: string, agent: ScanAgent) => void
): Promise<number> {
  if ((host.minor ?? 0) < 10 || (host.has && (!host.has('agents.list') || !host.has('workspace.list')))) return 0
  const list = (await host.call('workspace.list', { includeStatus: true })) as { workspaces: ScanRow[] }
  for (const row of list.workspaces) names.set(row.id, row.name)
  const busy = list.workspaces.filter((r) => (r.status?.terminalCount ?? 0) > 0).slice(0, SCAN_LIMIT)
  for (const row of busy) {
    try {
      const agents = (await host.call('agents.list', { workspaceId: row.id })) as { agents: ScanAgent[] }
      for (const agent of agents.agents) record(row.id, agent)
    } catch {
      // A workspace removed meanwhile is rejected; the others still count.
    }
  }
  return busy.length
}
