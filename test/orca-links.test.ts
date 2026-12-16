// The panel's side of workspace names (panel/tram/orca-links.js): which AI sessions lead from a
// task or an agent to its Orca workspace, and when the name shows. Synthetic data only.
import { assert, test } from 'orca/testing'
// @ts-expect-error plain JS module without type declarations
import { linkSessions, workspaceLink } from '../panel/tram/orca-links.js'
// @ts-expect-error plain JS module without type declarations
import { linkIndex } from '../panel/tram/data.js'

type Node = Record<string, unknown>
const node = (key: string, kind: string, extra: Node = {}): Node => ({ key, kind, state: 'todo', title: key, path: `${key}.md`, ...extra })

/** A branch task with a subtask; an old ended session held the task, a live one holds the subtask and has a sub-agent. */
function graph() {
  const nodes = [
    node('t', 'task'), node('st', 'task', { tree_parent: 't' }), node('lonely', 'task'), node('f', 'fact'),
    node('old', 'session', { session_id: 's-old', ended: '2026-12-01T00:00:00Z', heartbeat: '2026-12-01T00:00:00Z' }),
    node('live', 'session', { session_id: 's-live', heartbeat: '2026-12-12T10:00:00Z', tree_parent: 'st' }),
    node('sub', 'sub', { session_id: 's-sub', tree_parent: 'live' }),
    node('bare', 'session', {})
  ]
  const edges = [
    { source: 'st', target: 't', type: 'parentId' },
    { source: 'old', target: 't', type: 'task' },
    { source: 'live', target: 'st', type: 'task' },
    { source: 'sub', target: 'live', type: 'up' }
  ]
  const { byKey, links } = linkIndex(nodes, edges)
  return { byKey, links }
}

test('orca links (panel): a task leads through agents on it and its subtasks, live ones first', () => {
  const { byKey, links } = graph()
  assert.deepEqual(linkSessions(byKey.get('t'), byKey, links), ['s-live', 's-old'])
  assert.deepEqual(linkSessions(byKey.get('st'), byKey, links), ['s-live'])
  assert.deepEqual(linkSessions(byKey.get('lonely'), byKey, links), [])
  assert.deepEqual(linkSessions(byKey.get('f'), byKey, links), [])
})

test('orca links (panel): an agent leads through its own session, then the agents above it', () => {
  const { byKey, links } = graph()
  assert.deepEqual(linkSessions(byKey.get('sub'), byKey, links), ['s-sub', 's-live'])
  assert.deepEqual(linkSessions(byKey.get('bare'), byKey, links), [])
  assert.deepEqual(linkSessions(undefined, byKey, links), [])
})

test('orca links (panel): a name shows only for placed, named sessions', () => {
  const index = graph()
  const ctx = { workspaces: { 's-old': 'repo-a', 's-live': 'repo-b' } }
  assert.deepEqual(workspaceLink(index.byKey.get('t'), index, ctx), { sessions: ['s-live', 's-old'], name: 'repo-b' })
  assert.deepEqual(workspaceLink(index.byKey.get('sub'), index, ctx), { sessions: ['s-live'], name: 'repo-b' })
  assert.deepEqual(workspaceLink(index.byKey.get('t'), index, { workspaces: { 's-live': '', 's-old': 'repo-a' } }), { sessions: ['s-old'], name: 'repo-a' })
  assert.equal(workspaceLink(index.byKey.get('lonely'), index, ctx), null)
  assert.equal(workspaceLink(index.byKey.get('t'), index, { workspaces: {} }), null)
  assert.equal(workspaceLink(index.byKey.get('t'), index, null), null)
  assert.equal(workspaceLink(index.byKey.get('t'), null, ctx), null)
})
