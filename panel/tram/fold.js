// Links the graph leaves out though the export has them (the export contract does not change):
// both the drawing and the force layout skip them (view.js, settle.js, legend.js).

/**
 * The wave links (`projectId`) of subtasks whose parent task is shown: a subtask hangs off its
 * parent task (`parentId`), so a wave gets one line per task, not one more per subtask. A subtask
 * whose parent task is hidden (filter, ticks) keeps its wave link, so it is not left floating; so
 * does one in another wave than its parent task. `edges`: export edges; `shown(key)`: whether a
 * node is on the stage. Returns the Set of those edge objects.
 */
export function foldedEdges(edges, shown) {
  const wave = new Map()
  for (const e of edges) if (e.type === 'projectId') wave.set(e.source, e.target)
  const parented = new Set()
  for (const e of edges) {
    if (e.type !== 'parentId' || !shown(e.source) || !shown(e.target)) continue
    if (!wave.has(e.target) || wave.get(e.target) === wave.get(e.source)) parented.add(e.source)
  }
  const out = new Set()
  for (const e of edges) if (e.type === 'projectId' && parented.has(e.source)) out.add(e)
  return out
}
