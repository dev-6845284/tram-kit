// Copy brief: the worker's helpers (brief.ts, demo-brief.ts) and the panel's button and outcome text
// (panel/tram/brief.js), with a tiny fake DOM for the buttons. Synthetic data only.
import { assert, test } from 'orca/testing'
import type { GraphNode } from '../src/contract'
import { BRIEF_CAP, briefArgs, briefTaskId, clipBrief } from '../src/worker/brief'
import { demoGraph } from '../src/worker/demo'
import { demoBrief, sessionLines } from '../src/worker/demo-brief'
import { briefCommand } from '../src/worker/ssh'
// @ts-expect-error plain JS module without type declarations
import { BRIEF_ICON, briefButton, briefOutcome, copyBrief, hasBrief } from '../panel/tram/brief.js'

test('worker: only task keys give a task id, and tm gets it as one plain argument', () => {
  assert.equal(briefTaskId('pm:apbdjpfxmxlpqdho'), 'apbdjpfxmxlpqdho')
  assert.equal(briefTaskId('fact-x-abc123'), null)
  assert.equal(briefTaskId('pm:a b'), null)
  assert.equal(briefTaskId('pm:--help'), null)  // never an option to tm
  assert.equal(briefTaskId('pm:a-b_1'), 'a-b_1')
  assert.deepEqual(briefArgs('t0005'), ['task', 'brief', 't0005'])
  assert.throws(() => briefArgs("x'; id"), /not a task id/)
  assert.throws(() => briefArgs(''), /not a task id/)
})

test('worker: the remote brief command quotes every word and reads nothing from stdin', () => {
  const cmd = briefCommand({ host: 'box', tm: '~/bin/tm', vault: "/v/it's" }, 'abc123')
  assert.equal(cmd, `TASKMEM_VAULT='/v/it'\\''s' "$HOME"/'bin/tm' 'task' 'brief' 'abc123' </dev/null`)
  assert.throws(() => briefCommand({ host: 'box', tm: 'tm', vault: '/v' }, '$(id)'), /not a task id/)
})

test('worker: a long brief is cut at the cap with a closing line', () => {
  assert.deepEqual(clipBrief('a\r\nb'), { text: 'a\nb', truncated: false })
  const cut = clipBrief('x'.repeat(BRIEF_CAP + 10))
  assert.equal(cut.truncated, true)
  assert.ok(cut.text.startsWith('x'.repeat(BRIEF_CAP)) && cut.text.includes('Brief cut off by TRAM Kit'))
})

test('the TaskMem lines are worded as TaskMem task_brief writes them', () => {
  const [head, attach, recall, writes] = sessionLines('abc', 'SHARE LINK - share a recipe by link', 'demo')
  assert.equal(head, '## TaskMem')
  assert.equal(attach, 'Attach before you change anything: `session_attach(node=<your node id>, task_id="abc")` (your node id is ' +
    'injected at start). TASK LOCK: the call fails with E_CONFLICT while another node holds the task; a sub-agent of the holding ' +
    'session retries with `shared=true`; use `force=true` only when told to take the task over.')
  assert.equal(recall, 'Recall first: `memory_recall(realm="demo", query="SHARE LINK")`; write lessons to realm `demo`.')
  assert.ok(writes.includes('task_done(task_id, summary_md)') && writes.includes('node=<your node id>'))
})

test('demo brief: TaskMem\'s sections from the demo graph, marked as demo data', () => {
  const doc = demoGraph(new Date('2026-12-13T10:00:00Z'))
  const task = doc.nodes.find((n) => n.key === 'demo-task-1-1') as GraphNode
  const text = demoBrief(task, doc)
  assert.ok(text.startsWith('> **Demo data.**'))
  assert.ok(text.includes('# Brief: SHOPPING LIST - turn a recipe into a list\n\nTask id `demo-task-1-1` · project Recipe app / W1 First version / W2 Sharing'))
  for (const heading of ['## Goal', '## Deliverable\nTurn a recipe into a list.', '## Acceptance', '## Open subtasks',
    '## Out of scope (sibling tasks)', '## Dependencies (summary first)\n### RECIPE LIST - list and search recipes (done)',
    '## Memory (realm demo)', '## TaskMem']) assert.ok(text.includes(heading), heading)
  const open = text.split('## Open subtasks\n')[1].split('\n\n')[0]
  assert.ok(open.includes('Build: turn a recipe into a list (todo, `demo-sub-1-1-1`)'))
  assert.ok(!open.includes('Plan:'), 'the finished subtask is left out')
  const siblings = text.split('## Out of scope (sibling tasks)\n')[1].split('\n\n')[0]
  assert.ok(siblings.includes('SHARE LINK') && !siblings.includes('SHOPPING LIST') && !siblings.includes('Build:'))
  const plain = demoBrief(doc.nodes.find((n) => n.key === 'demo-task-2-0') as GraphNode, doc)
  assert.ok(!plain.includes('## Open subtasks') && !plain.includes('## Dependencies'))
})

test('panel: the outcome says what happened, clipboard failures included', () => {
  assert.equal(briefOutcome({ text: '# Brief' }, true), 'Brief copied')
  assert.equal(briefOutcome({ text: '# Brief', demo: true }, true), 'Brief copied (demo data)')
  assert.equal(briefOutcome({ text: '# Brief', truncated: true }, true), 'Brief copied (cut off: run tm task brief for the whole text)')
  assert.equal(briefOutcome({ text: '# Brief' }, false), 'Brief not copied: the clipboard refused it')
  assert.equal(briefOutcome({ text: '', error: 'E_NOT_FOUND: task x not found' }, false), 'Brief not copied: E_NOT_FOUND: task x not found')
  assert.equal(briefOutcome(null, false), 'Brief not copied: TaskMem gave no brief')
})

test('panel: copyBrief copies the worker\'s text as is and never copies an error', async () => {
  const copied: string[] = []
  const copy = async (text: string) => { copied.push(text); return true }
  assert.equal(await copyBrief('pm:a', { request: async (key: string) => ({ key, text: `# Brief ${key}\n` }), copy }), 'Brief copied')
  assert.deepEqual(copied, ['# Brief pm:a\n'])
  assert.equal(await copyBrief('pm:b', { request: async () => ({ text: '', error: 'boom' }), copy }), 'Brief not copied: boom')
  assert.equal(await copyBrief('pm:c', { request: async () => { throw new Error('worker gone') }, copy }), 'Brief not copied: worker gone')
  assert.equal(copied.length, 1)
  assert.equal(await copyBrief('pm:d', { request: async () => ({ text: 'x' }), copy: async () => false }), 'Brief not copied: the clipboard refused it')
})

/** Just enough DOM for ui.js el() / iconButton(). */
function withDom<T>(fn: () => T): T {
  type Fake = { tag: string; attrs: Record<string, string>; dataset: Record<string, string>; listeners: Record<string, () => unknown>; className: string; innerHTML: string; textContent: string; style: { cssText: string }; children: unknown[]; setAttribute(k: string, v: string): void; addEventListener(k: string, f: () => unknown): void; append(c: unknown): void }
  const g = globalThis as { document?: unknown }
  const before = g.document
  g.document = {
    createElement: (tag: string): Fake => ({
      tag, attrs: {}, dataset: {}, listeners: {}, className: '', innerHTML: '', textContent: '', style: { cssText: '' }, children: [],
      setAttribute(k, v) { this.attrs[k] = v }, addEventListener(k, f) { this.listeners[k] = f }, append(c) { this.children.push(c) }
    })
  }
  try { return fn() } finally { g.document = before }
}

test('panel: task notes and to-do rows get a keyboard-reachable Copy brief button; other notes do not', async () => {
  assert.equal(hasBrief({ kind: 'task' }), true)
  assert.equal(hasBrief({ kind: 'fact' }), false)
  const told: string[] = []
  const button = withDom(() => briefButton({ key: 'pm:a', kind: 'task' }, (t: string) => told.push(t), { class: 'icon tiny todo-act todo-brief' },
    { request: async () => ({ text: '# Brief' }), copy: async () => true }))
  assert.equal(button.tag, 'button')
  assert.equal(button.attrs.type, 'button')
  assert.equal(button.attrs['aria-label'], 'Copy brief (hand-off text for an agent)')
  assert.equal(button.attrs['data-brief'], 'pm:a')
  assert.equal(button.className, 'icon tiny todo-act todo-brief')
  assert.equal(button.dataset.icon, BRIEF_ICON)
  assert.ok(button.innerHTML.startsWith('<svg'), 'the icon is in the vendored set')
  await button.listeners.click()
  assert.deepEqual(told, ['Brief copied'])
  assert.equal(withDom(() => briefButton({ key: 'fact-x', kind: 'fact' }, () => {})), null)
})
