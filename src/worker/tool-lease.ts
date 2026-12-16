// "Long-tool lease" status for the panel: is TaskMem's PreToolUse hook (`tm hooks install --tool-lease`)
// installed? Read only from the export (TRAM never reads Claude Code settings itself): TaskMem's optional
// `producer.tool_lease_hook` (true / false / null) wins; an older export without it still proves the hook
// runs when a live agent's lease ends further ahead than an idle lease can reach.
import type { GraphDoc } from '../contract'

export type ToolLease = 'on' | 'off' | 'unknown'

/** TaskMem's idle lease (attach, end of a turn); only the tool hook extends a lease beyond it. */
export const IDLE_LEASE_MIN = 30

/** A live session or sub whose lease ends more than IDLE_LEASE_MIN (plus a minute's slack) after `generated`. */
function longLeaseSeen(doc: GraphDoc): boolean {
  const at = Date.parse(doc.generated)
  if (Number.isNaN(at)) return false
  const limit = at + (IDLE_LEASE_MIN + 1) * 60_000
  return doc.nodes.some((n) => (n.kind === 'session' || n.kind === 'sub') && n.state === 'live'
    && typeof n.lease_until === 'string' && Date.parse(n.lease_until) > limit)
}

export function toolLeaseState(doc: GraphDoc): ToolLease {
  const flag = doc.producer?.tool_lease_hook
  if (flag === true) return 'on'
  if (flag === false) return longLeaseSeen(doc) ? 'on' : 'off'  // another host's agents may have it
  return longLeaseSeen(doc) ? 'on' : 'unknown'
}
