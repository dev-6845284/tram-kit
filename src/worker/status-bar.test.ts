// The status bar item (status-bar.ts): text, tone, tooltip and visibility per state, the codename
// mapping from a synthetic export, and the change-only, rate-limited `statusBar.update` calls.
import { assert, test } from 'orca/testing'
import type { GraphDoc, GraphNode } from '../contract'
import {
  STATUS_MIN_GAP_MS, StatusBar, TOOLTIP_AGENTS, codename, liveAgents, sessionCodenames, statusBarMode, statusItem,
  type BarAgent, type BarInput, type StatusItem
} from './status-bar'

const agent = (sessionId: string, state: BarAgent['state'], since = 0, workspace: string | null = 'ws-1'): BarAgent =>
  ({ sessionId, state, kind: 'claude', workspace, since })

const input = (agents: BarAgent[], mode: BarInput['mode'] = 'agents'): BarInput => ({
  agents, mode, codenames: new Map([['s1', 'STATUS BAR'], ['s2', 'PIXEL ZOOM']]), workspaces: new Map([['ws-1', 'tram-kit']])
})

const node = (key: string, kind: string, extra: Partial<GraphNode> = {}): GraphNode => ({
  key, kind, state: 'active', realm: 'alpha', title: key, path: `${key}.md`, created: null, updated: null, archived: false,
  tree_parent: null, depth: 0, order: 0, ...extra
})

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

test('status bar: counts working and waiting, leaving out zeros; blocked counts as waiting, done not at all', () => {
  const item = statusItem(input([agent('s1', 'working'), agent('s2', 'working'), agent('s3', 'blocked'), agent('s4', 'done')]))
  assert.equal(item.text, '2 working · 1 waiting')
  assert.equal(item.tone, 'warning')
  assert.equal(item.visible, true)
  assert.equal(item.icon, 'agent')
  assert.equal(statusItem(input([agent('s1', 'working')])).text, '1 working')
  assert.equal(statusItem(input([agent('s1', 'working')])).tone, 'neutral')
  assert.equal(statusItem(input([agent('s1', 'waiting')])).text, '1 waiting')
})

test('status bar: idle is hidden by default, TRAM idle with Always, and Off always hides', () => {
  const idle = statusItem(input([agent('s1', 'done')]))
  assert.equal(idle.visible, false)
  assert.equal(idle.text, 'TRAM idle')
  assert.equal(statusItem(input([], 'always')).visible, true)
  assert.equal(statusItem(input([agent('s1', 'waiting')], 'off')).visible, false)
  assert.equal(statusBarMode({ statusBar: 'always' }), 'always')
  assert.equal(statusBarMode({ statusBar: 'nonsense' }), 'agents')
  assert.equal(statusBarMode(null), 'agents')
})

test('status bar: the tooltip lists waiting agents first with codename, kind and workspace name', () => {
  const item = statusItem(input([agent('s2', 'working', 1), agent('s1', 'waiting', 5), agent('s9', 'working', 2, null)]))
  const lines = item.tooltip.split('\n')
  assert.equal(lines[0], 'TRAM Kit agents: 2 working · 1 waiting')
  assert.equal(lines[1], 'Waiting: STATUS BAR · claude · tram-kit')
  assert.equal(lines[2], 'Working: PIXEL ZOOM · claude · tram-kit')
  assert.equal(lines[3], 'Working: no TaskMem task · claude')
  assert.match(lines[4], /^Press to show or hide the right sidebar/)
})

test('status bar: the tooltip lists at most TOOLTIP_AGENTS agents and counts the rest', () => {
  const many = Array.from({ length: TOOLTIP_AGENTS + 3 }, (_, i) => agent(`x${i}`, 'working', i))
  const lines = statusItem(input(many)).tooltip.split('\n')
  assert.equal(lines.length, TOOLTIP_AGENTS + 3)
  assert.equal(lines[TOOLTIP_AGENTS + 1], 'and 3 more')
})

test('status bar: codenames come from the main session task, else a sub-agent task', () => {
  const doc = {
    nodes: [
      node('ses-a', 'session', { session_id: 'sa' }), node('sub-a', 'sub', { session_id: 'sa' }),
      node('ses-b', 'session', { session_id: 'sb' }), node('sub-b', 'sub', { session_id: 'sb' }),
      node('pm:t1', 'task', { title: 'STATUS BAR - TRAM status bar item' }), node('pm:t2', 'task', { title: 'PIXEL ZOOM v2 - zoom' }),
      node('pm:t3', 'task', { title: 'No codename here' })
    ],
    edges: [
      { source: 'ses-a', target: 'pm:t1', type: 'task', tree: false }, { source: 'sub-a', target: 'pm:t3', type: 'task', tree: false },
      { source: 'sub-b', target: 'pm:t2', type: 'task', tree: false }
    ]
  } as unknown as GraphDoc
  const names = sessionCodenames(doc)
  assert.equal(names.get('sa'), 'STATUS BAR')
  assert.equal(names.get('sb'), 'PIXEL ZOOM v2')
  assert.equal(sessionCodenames(null).size, 0)
  assert.equal(codename('No codename here'), 'No codename here')
  assert.equal(codename('x'.repeat(60)).length, 40)
})

test('status bar: liveAgents drops agents Orca has not heard from within the TTL', () => {
  const map = new Map([
    ['s1', { state: 'working' as const, at: 1_000, kind: 'claude', workspace: 'ws-1', since: 900 }],
    ['s2', { state: 'working' as const, at: 10, kind: null, workspace: null, since: 5 }]
  ])
  assert.deepEqual(liveAgents(map, 500, 1_200).map((a) => a.sessionId), ['s1'])
})

test('status bar: sends only changes, at most once per gap, and logs a failing host once', async () => {
  const calls: StatusItem[] = []
  const logs: string[] = []
  let text = 'a'
  let fail = false
  const bar = new StatusBar({
    call: async (_m, item) => { if (fail) throw new Error('not_permitted'); calls.push(item) },
    has: () => true,
    log: (m) => logs.push(m)
  }, () => ({ id: 'agents', text, icon: 'agent', tone: 'neutral', tooltip: '', visible: true }))
  bar.refresh()
  await sleep(20)
  assert.equal(calls.length, 1)
  bar.refresh()  // nothing changed: no call
  text = 'b'
  bar.refresh()  // still inside the gap: one timer for both
  await sleep(50)
  assert.equal(calls.length, 1, 'the second change waits for the gap')
  await sleep(STATUS_MIN_GAP_MS)
  assert.deepEqual(calls.map((c) => c.text), ['a', 'b'])
  fail = true
  text = 'c'
  bar.refresh()
  await sleep(STATUS_MIN_GAP_MS + 50)
  text = 'd'
  bar.refresh()
  await sleep(STATUS_MIN_GAP_MS + 50)
  assert.equal(logs.length, 1)
  bar.dispose()
})

test('status bar: an Orca without statusBar.update gets no calls', async () => {
  let called = 0
  const bar = new StatusBar({ call: async () => { called++ }, has: () => false, log: () => {} },
    () => ({ id: 'agents', text: 'x', icon: 'agent', tone: 'neutral', tooltip: '', visible: true }))
  bar.refresh()
  await sleep(20)
  assert.equal(called, 0)
  bar.dispose()
})
