// Text fields keep focus, caret and typed text through live redraws (keep-focus.js, the tree
// pane's selection bar, the filter drawer). A small fake DOM stands in for the webview.
import { assert, test } from 'orca/testing'
// @ts-expect-error plain JS module without type declarations
import { keepFocus, replaceAround } from '../panel/tram/keep-focus.js'
// @ts-expect-error plain JS module without type declarations
import { annotate } from '../panel/tram/stages.js'
// @ts-expect-error plain JS module without type declarations
import { Forest, Selection } from '../panel/tram/tree-model.js'
// @ts-expect-error plain JS module without type declarations
import { FilterModel, renderFilter } from '../panel/tram/filter.js'
// @ts-expect-error plain JS module without type declarations
import { TreeView } from '../panel/tram/tree.js'

type Fake = FakeEl
const TEXT = new Set(['text', 'search', ''])

class FakeDoc {
  activeElement: Fake | null = null
  body = new FakeEl(this, 'body')
  createElement(tag: string) { return new FakeEl(this, tag) }
}

class FakeEl {
  parentNode: FakeEl | null = null
  childNodes: FakeEl[] = []
  attrs = new Map<string, string>()
  listeners = new Map<string, ((e: unknown) => void)[]>()
  style = { cssText: '' }
  dataset: Record<string, string> = {}
  className = ''
  textContent = ''
  innerHTML = ''
  tabIndex = -1
  checked = false
  indeterminate = false
  disabled = false
  private text = ''
  private sel: [number, number, string] = [0, 0, 'none']
  constructor(public ownerDocument: FakeDoc, public tag: string) {}
  get type() { return this.attrs.get('type') ?? '' }
  get textField() { return this.tag === 'textarea' || (this.tag === 'input' && TEXT.has(this.type)) }
  get value() { return this.text }
  set value(v: string) { this.text = String(v); this.sel = [this.text.length, this.text.length, 'none'] }
  get selectionStart() { return this.textField ? this.sel[0] : null }
  get selectionEnd() { return this.textField ? this.sel[1] : null }
  get selectionDirection() { return this.textField ? this.sel[2] : null }
  setSelectionRange(a: number, b: number, d = 'none') { this.sel = [a, b, d] }
  get children() { return this.childNodes }
  get isConnected(): boolean { return this === this.ownerDocument.body || !!this.parentNode?.isConnected }
  setAttribute(k: string, v: string) { this.attrs.set(k, String(v)) }
  getAttribute(k: string) { return this.attrs.get(k) ?? null }
  removeAttribute(k: string) { this.attrs.delete(k) }
  addEventListener(type: string, fn: (e: unknown) => void) { this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]) }
  fire(type: string, e: Record<string, unknown> = {}) { for (const fn of this.listeners.get(type) ?? []) fn({ target: this, preventDefault() {}, stopPropagation() {}, ...e }) }
  focus() { this.ownerDocument.activeElement = this }
  blurIfGone() { const d = this.ownerDocument; if (d.activeElement && !d.activeElement.isConnected) d.activeElement = d.body }
  append(...nodes: FakeEl[]) { for (const n of nodes) this.insert(n, this.childNodes.length) }
  insert(n: FakeEl, at: number) {
    if (n.parentNode) n.detach()
    n.parentNode = this
    this.childNodes.splice(at, 0, n)
  }
  detach() {
    const p = this.parentNode
    if (!p) return
    p.childNodes.splice(p.childNodes.indexOf(this), 1)
    this.parentNode = null
    this.blurIfGone()  // as in a browser: a removed focused element loses focus
  }
  remove() { this.detach() }
  replaceChildren(...nodes: FakeEl[]) { for (const c of [...this.childNodes]) c.detach(); this.append(...nodes) }
  before(...nodes: FakeEl[]) { const p = this.parentNode!; for (const n of nodes) p.insert(n, p.childNodes.indexOf(this)) }
  after(...nodes: FakeEl[]) { const p = this.parentNode!; nodes.forEach((n, i) => p.insert(n, p.childNodes.indexOf(this) + 1 + i)) }
  contains(n: FakeEl | null): boolean { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false }
  all(): FakeEl[] { return this.childNodes.flatMap((c) => [c, ...c.all()]) }
  querySelectorAll(q: string) {
    const m = /^\[aria-label\]$/.exec(q)
    return m ? this.all().filter((n) => n.attrs.has('aria-label')) : []
  }
  querySelector(q: string) {
    const m = /^(\w+)?\[aria-label="(.+)"\]$/.exec(q)
    return m ? this.all().find((n) => (!m[1] || n.tag === m[1]) && n.getAttribute('aria-label') === m[2]) ?? null : null
  }
  scrollIntoView() {}
}

function withDom<T>(fn: (doc: FakeDoc) => T): T {
  const g = globalThis as { document?: unknown }
  const before = g.document
  const doc = new FakeDoc()
  g.document = doc
  try { return fn(doc) } finally { g.document = before }
}

const memory = () => { const m = new Map(); return { get: async (k: string) => m.get(k) ?? null, set: async (k: string, v: unknown) => { m.set(k, v) } } }

function vault() {
  const node = (key: string, kind: string, extra = {}) =>
    ({ key, kind, state: 'active', title: key, tree_parent: null, depth: 0, order: 0, path: `${key}.md`, archived: false, ...extra })
  const nodes = [node('p', 'project'), node('t1', 'task', { tree_parent: 'p', depth: 1, state: 'todo' })]
  annotate(nodes, [])
  return new Forest(nodes)
}

/** Types "Light"-like text with the caret mid-word, as a user part-way through a name. */
function typeInto(field: FakeEl, text: string, caret: number) {
  field.focus()
  field.value = text
  field.setSelectionRange(caret, caret)
}

test('keep focus: replaceAround never detaches the kept field', () => withDom((doc) => {
  const bar = doc.body
  const name = doc.createElement('input')
  replaceAround(bar, name, [doc.createElement('select')], [doc.createElement('button')])
  typeInto(name, 'half a na', 4)
  replaceAround(bar, name, [doc.createElement('select')], [doc.createElement('button'), doc.createElement('button')])
  assert.equal(bar.childNodes.length, 4)
  assert.equal(bar.childNodes[1], name)
  assert.equal(doc.activeElement, name)
  assert.deepEqual([name.value, name.selectionStart], ['half a na', 4])
}))

test('keep focus: keepFocus restores focus, text and caret on a replaced field', () => withDom((doc) => {
  const root = doc.createElement('div')
  doc.body.append(root)
  const make = () => { const i = doc.createElement('input'); i.setAttribute('type', 'text'); i.setAttribute('aria-label', 'Theme name'); return i }
  const first = make()
  root.replaceChildren(first)
  typeInto(first, 'Sunset', 3)
  first.setSelectionRange(1, 3, 'backward')
  keepFocus(root, () => root.replaceChildren(make()))
  const next = root.childNodes[0]
  assert.notEqual(next, first)
  assert.equal(doc.activeElement, next)
  assert.deepEqual([next.value, next.selectionStart, next.selectionEnd, next.selectionDirection], ['Sunset', 1, 3, 'backward'])
}))

test('keep focus: keepFocus leaves focus alone when it is elsewhere', () => withDom((doc) => {
  const root = doc.createElement('div')
  const other = doc.createElement('input')
  doc.body.append(root, other)
  other.focus()
  keepFocus(root, () => root.replaceChildren(doc.createElement('input')))
  assert.equal(doc.activeElement, other)
}))

test('keep focus: the tree selection name survives live updates, then saves', () => withDom((doc) => {
  const root = doc.createElement('div')
  const bar = doc.createElement('div')
  doc.body.append(bar, root)
  const selection = new Selection(memory())
  const filter = new FilterModel(memory())
  let checks = 0
  const tree = new TreeView(root, bar, { onSelect() {}, onChecks: () => checks++, onExpand() {} })
  const ctx = { forest: vault(), selection, filter, theme: {}, art: null, project: null }
  tree.update(ctx)
  const name = bar.querySelector('input[aria-label="Selection name"]')!
  typeInto(name, 'Focus che', 5)
  for (let i = 0; i < 20; i++) tree.update({ ...ctx, forest: vault() })  // agent status / new export
  assert.equal(bar.querySelector('input[aria-label="Selection name"]'), name)
  assert.equal(doc.activeElement, name)
  assert.deepEqual([name.value, name.selectionStart], ['Focus che', 5])
  name.value = 'Focus check'
  name.fire('keydown', { key: 'Enter' })
  assert.deepEqual(selection.sets.map((s: { name: string }) => s.name), ['Focus check'])
  assert.equal(selection.active, 'Focus check')
  assert.equal(name.value, '')
  assert.equal(checks, 1)
}))

test('keep focus: the filter name and a focused matrix box survive redraws', () => withDom((doc) => {
  const root = doc.createElement('div')
  doc.body.append(root)
  const model = new FilterModel(memory())
  const draw = () => renderFilter(root, model, new Map(), {}, () => {}, null)
  draw()
  const name = root.querySelector('input[aria-label="Filter name"]')!
  typeInto(name, 'Open wo', 7)
  draw()
  assert.equal(root.querySelector('input[aria-label="Filter name"]'), name)
  assert.deepEqual([doc.activeElement === name, name.value, name.selectionStart], [true, 'Open wo', 7])
  const box = root.all().find((n) => n.type === 'checkbox')!
  box.focus()
  draw()
  assert.notEqual(root.all().find((n) => n.type === 'checkbox'), box)
  assert.equal(doc.activeElement?.getAttribute('aria-label'), box.getAttribute('aria-label'))
}))
