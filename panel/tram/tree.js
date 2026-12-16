// The tree pane: the TaskMem hierarchy with tri-state checkboxes (an extra content filter),
// named selection sets linked to Orca projects, and keyboard navigation (arrows, Space, Enter).
import { colorKey, TYPES } from './style.js'
import { keepFocus, replaceAround } from './keep-focus.js'
import { el, icon, iconButton, nodeIcon, reachButton } from './ui.js'
import { AGENT_REALM, AGENT_REALM_NOTE } from './agent-hint-model.js'
import { linkState } from './tree-model.js'

const ROW_INDENT = 14  // px at the 12 px text size; drawn in rem so the Text size setting scales it
const MAX_ROWS = 3000
const PIN_LABEL = 'Realm global always selected'
const PIN_HINT = `Pinned: ${PIN_LABEL} is on (tree action bar)`

export class TreeView {
  constructor(root, bar, { onSelect, onChecks, onExpand }) {
    this.root = root
    this.bar = bar
    this.onSelect = onSelect
    this.onChecks = onChecks
    this.onExpand = onExpand
    this.forest = null
    this.expanded = new Set()
    this.selected = null
    this.rows = []
    root.setAttribute('role', 'tree')
    root.tabIndex = 0
    root.addEventListener('keydown', (e) => this.key(e))
  }

  /** `ctx`: { forest, selection, filter, theme, art (theme art or null), project, access (Orca's workspace:read, false when withheld) }. */
  update(ctx) {
    Object.assign(this, ctx)
    this.render()
  }

  passes(node) {
    if (this.filter.appliesTo('tree') && !this.filter.allows(node)) return false
    return !(this.selection.appliesTo('tree') && !this.selection.isOn(node.key))
  }

  visibleRows() {
    const shown = this.forest.anyBelow((n) => this.passes(n))
    const rows = []
    const walk = (node, depth) => {
      if (!shown.get(node.key) || rows.length >= MAX_ROWS) return
      const kids = this.forest.children(node.key).filter((c) => shown.get(c.key))
      rows.push({ node, depth, kids: kids.length, faded: !this.passes(node) })
      if (this.expanded.has(node.key)) for (const c of kids) walk(c, depth + 1)
    }
    for (const r of this.forest.roots) walk(r, 0)
    return rows
  }

  render() {
    // Before the first read the pane said nothing at all, which looked like a missing tree.
    if (!this.forest) return void this.root.replaceChildren(el('p', { class: 'meta pad', text: 'Reading the vault…' }))
    keepFocus(this.bar, () => this.renderBar())  // a focused bar button keeps focus too
    const states = this.selection.states(this.forest)
    this.rows = this.visibleRows()
    this.root.replaceChildren(...this.rows.map((row) => this.rowEl(row, states.get(row.node.key))))
    if (!this.rows.length) this.root.append(el('p', { class: 'meta pad', text: 'Nothing matches the filter.' }))
    this.root.setAttribute('aria-activedescendant', this.selected ? `t-${cssId(this.selected)}` : '')
  }

  rowEl({ node, depth, kids, faded }, state) {
    const open = this.expanded.has(node.key)
    const type = TYPES.find((t) => t.id === node.type)
    const chevron = kids
      ? iconButton(open ? 'chevron-down' : 'chevron-right', open ? 'Collapse' : 'Expand', (e) => { e.stopPropagation(); this.toggleOpen(node.key) },
        { class: 'icon tiny', tabindex: '-1' })
      : el('span', { class: 'spacer' })
    const box = el('input', { type: 'checkbox', tabindex: '-1', 'aria-label': `Include ${node.title || node.key}` })
    box.checked = state !== 'off'
    box.indeterminate = state === 'mixed'
    const pinned = this.selection.isPinned(node.key)
    if (pinned) {
      Object.assign(box, { disabled: true, title: PIN_HINT })
      box.setAttribute('aria-label', `Include ${node.title || node.key} (pinned by ${PIN_LABEL})`)
    }
    box.addEventListener('click', (e) => e.stopPropagation())
    box.addEventListener('change', () => this.check(node.key))
    const color = this.theme[colorKey(node)] ?? this.theme.text
    const glyph = nodeIcon(node, type?.glyph ?? 'file-text', this.art, color)
    glyph.style.color = color
    // Realm global holds the agent sessions: its row says so, since unticking it hides them.
    const agentRealm = node.kind === 'realm' && node.realm === AGENT_REALM
    const row = el('div', {
      id: `t-${cssId(node.key)}`, role: 'treeitem', class: `row${faded ? ' faded' : ''}${node.key === this.selected ? ' sel' : ''}`,
      'aria-level': String(depth + 1), 'aria-selected': String(node.key === this.selected), 'data-key': node.key,
      'aria-expanded': kids ? String(open) : null, title: `${type?.label ?? node.kind} · ${node.stage}${agentRealm && !pinned ? ` · ${AGENT_REALM_NOTE}: untick it and the graph hides the agents` : ''}${pinned ? ` · ${PIN_HINT}` : ''}`,
      style: `padding-left:${(4 + depth * ROW_INDENT) / 12}rem`
    }, [chevron, box, glyph, el('span', { class: 'label', text: node.title || node.key }),
      agentRealm ? el('span', { class: 'row-note', text: `· ${AGENT_REALM_NOTE}` }) : null, pinned ? pinMark() : null, kids && !open ? el('span', { class: 'count', text: String(kids) }) : null])
    row.addEventListener('click', () => this.onSelect(node.key))
    row.addEventListener('dblclick', () => kids && this.toggleOpen(node.key))
    return row
  }

  toggleOpen(key, force) {
    const open = force ?? !this.expanded.has(key)
    if (open) this.expanded.add(key)
    else this.expanded.delete(key)
    this.onExpand([...this.expanded])
    this.render()
  }

  check(key) {
    if (this.selection.isPinned(key)) return  // its box is disabled; Space does nothing either
    this.selection.toggle(this.forest, key)
    this.onChecks()
  }

  /** Selects `key`, opening its ancestors and scrolling it into view. */
  reveal(key) {
    this.selected = key
    if (this.forest) for (const a of this.forest.ancestors(key)) this.expanded.add(a)
    this.onExpand([...this.expanded])
    this.render()
    this.root.querySelector(`#t-${cssId(key)}`)?.scrollIntoView({ block: 'nearest' })
  }

  setAllOpen(open) {
    this.expanded = open ? new Set(this.rows.filter((r) => r.kids).map((r) => r.node.key)) : new Set()
    if (open) for (const r of this.forest.roots) this.expanded.add(r.key)
    this.onExpand([...this.expanded])
    this.render()
  }

  key(e) {
    const at = this.rows.findIndex((r) => r.node.key === this.selected)
    const row = this.rows[at]
    const go = (i) => {
      const target = this.rows[Math.max(0, Math.min(this.rows.length - 1, i))]
      if (target) this.onSelect(target.node.key)
    }
    const actions = {
      ArrowDown: () => go(at + 1),
      ArrowUp: () => go(at - 1),
      Home: () => go(0),
      End: () => go(this.rows.length - 1),
      ArrowRight: () => row?.kids && !this.expanded.has(row.node.key) ? this.toggleOpen(row.node.key, true) : go(at + 1),
      ArrowLeft: () => row && this.expanded.has(row.node.key) ? this.toggleOpen(row.node.key, false)
        : row && this.forest.parent.get(row.node.key) && this.onSelect(this.forest.parent.get(row.node.key)),
      ' ': () => row && this.check(row.node.key),
      Enter: () => row && this.onSelect(row.node.key)
    }
    if (!actions[e.key]) return
    e.preventDefault()
    actions[e.key]()
  }

  /**
   * The name box is made once and never leaves the bar: live updates (agent status, a new export)
   * redraw the bar around it, so its focus, caret and typed text survive (a re-added box lost focus).
   */
  nameBox() {
    if (this.nameInput) return this.nameInput
    this.nameInput = el('input', { type: 'text', placeholder: 'Name', 'aria-label': 'Selection name', class: 'name' })
    this.nameInput.addEventListener('keydown', (e) => e.key === 'Enter' && this.saveName())
    return this.nameInput
  }

  saveName() {
    if (!this.nameInput.value.trim()) return
    this.selection.saveSet(this.nameInput.value)
    this.nameInput.value = ''
    this.onChecks()
  }

  renderBar() {
    const sel = this.selection
    const select = el('select', { 'aria-label': 'Saved selection', onchange: (e) => { sel.applySet(e.target.value); this.onChecks() } }, [
      el('option', { value: '', text: sel.active ? 'Saved selections' : 'Unsaved selection' }),
      ...sel.sets.map((s) => el('option', { value: s.name, text: s.project ? `${s.name} (${s.project.name})` : s.name }))
    ])
    select.value = sel.active ?? ''
    const linked = sel.sets.find((s) => s.name === sel.active)?.project
    const can = linkState({ active: sel.active, project: this.project, access: this.access })
    const link = linked
      ? iconButton('unlink', `Unlink from Orca project ${linked.name}`, () => { sel.linkActive(null); this.onChecks() })
      : iconButton('link', can.title, () => { sel.linkActive(this.project); this.onChecks() }, { disabled: can.enabled ? null : '' })
    replaceAround(this.bar, this.nameBox(), [select], [
      iconButton('save', 'Save as a named selection', () => this.saveName()),
      iconButton('trash-2', 'Delete the selected saved selection', () => { if (sel.active) sel.removeSet(sel.active); this.onChecks() },
        { disabled: sel.active ? null : '' }),
      link,
      el('span', { class: 'sep' }),
      iconButton('square-check', 'Tick everything', () => { sel.setAll(this.forest, true); this.onChecks() }),
      iconButton('square', 'Untick everything', () => { sel.setAll(this.forest, false); this.onChecks() }),
      iconButton('chevrons-up-down', 'Expand the shown branches', () => this.setAllOpen(true)),
      iconButton('chevrons-down-up', 'Collapse all', () => this.setAllOpen(false)),
      reachButton(sel.reach, 'Tree ticks', (reach) => { sel.reach = reach; this.onChecks() }),
      pinButton(sel, () => { sel.pinGlobal = !sel.pinGlobal; this.onChecks() })
    ])
  }
}

/**
 * Realm global always selected: a toggle (aria-pressed) whose aria-label stays the same, so
 * keepFocus finds it again after a redraw. Disabled when the vault has no Realm global.
 */
function pinButton(sel, onToggle) {
  const has = sel.pinned.size > 0
  const title = !has ? `${PIN_LABEL}: this vault has no Realm global`
    : sel.pinGlobal ? `${PIN_LABEL}: on. Untick everything, unticking a parent and saved selections leave Realm global and its agents ticked. Click to turn off.`
      : `${PIN_LABEL}: off. Click to keep Realm global and its agents ticked.`
  return iconButton('pin', title, onToggle, {
    class: 'icon pin', 'aria-label': PIN_LABEL, 'aria-pressed': String(has && sel.pinGlobal), disabled: has ? null : ''
  })
}

const pinMark = () => el('span', { class: 'row-pin', title: PIN_HINT }, [icon('pin')])

/** Node keys (`pm:abc`, basenames) as safe element ids. */
export function cssId(key) {
  return String(key).replace(/[^a-zA-Z0-9_-]/g, (c) => `_${c.charCodeAt(0).toString(16)}`)
}
