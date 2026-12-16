// The type × stage filter: a matrix of checkboxes (columns: node types, rows: stages), named
// filter sets, and where it applies (both views, the graph or the tree). Kept in storage.
import { sampleNode } from './art.js'
import { STAGES, TYPES } from './style.js'
import { keepFocus, replaceAround } from './keep-focus.js'
import { artImage, el, iconButton, reachButton, swatch } from './ui.js'
import { BigSaver } from './saver.js'

const STORE_KEY = 'filter'
const cell = (type, stage) => `${type}|${stage}`
/** New panels hide archived notes; everything else shows. */
export const DEFAULT_HIDDEN = TYPES.map((t) => cell(t.id, 'archived'))

export class FilterModel {
  /** `onError(error)`: the filter could not be read or saved (big values go in parts, saver.js). */
  constructor(storage, { onError } = {}) {
    this.saver = new BigSaver(storage, onError ? { onError } : {})
    this.hidden = new Set(DEFAULT_HIDDEN)
    this.sets = []
    this.active = null
    this.reach = 'both'
  }

  async load() {
    const saved = await this.saver.read(STORE_KEY)
    if (saved && typeof saved === 'object') {
      if (Array.isArray(saved.hidden)) this.hidden = new Set(saved.hidden)
      this.sets = Array.isArray(saved.sets) ? saved.sets.filter((s) => s && s.name && Array.isArray(s.hidden)) : []
      this.active = this.sets.some((s) => s.name === saved.active) ? saved.active : null
      if (['both', 'graph', 'tree'].includes(saved.reach)) this.reach = saved.reach
    }
    return this
  }

  save() {
    const data = { hidden: [...this.hidden], sets: this.sets, active: this.active, reach: this.reach }
    return this.saver.save(STORE_KEY, data)
  }

  allows(node) {
    return !this.hidden.has(cell(node.type, node.stage))
  }

  appliesTo(view) {
    return this.reach === 'both' || this.reach === view
  }

  isOn(type, stage) {
    return !this.hidden.has(cell(type, stage))
  }

  /** Changes cells; any change leaves the named set (it shows as modified). */
  set(cells, on) {
    for (const c of cells) {
      if (on) this.hidden.delete(c)
      else this.hidden.add(c)
    }
    this.active = this.matchingSet()
  }

  toggle(type, stage) {
    this.set([cell(type, stage)], !this.isOn(type, stage))
  }

  /** Row, column or whole-matrix toggle: all on → all off, otherwise all on. */
  toggleGroup(cells) {
    const allOn = cells.every((c) => !this.hidden.has(c))
    this.set(cells, !allOn)
  }

  row(stage) {
    return TYPES.map((t) => cell(t.id, stage))
  }

  column(type) {
    return STAGES.map((s) => cell(type, s.id))
  }

  all() {
    return TYPES.flatMap((t) => this.column(t.id))
  }

  matchingSet() {
    const key = [...this.hidden].sort().join(',')
    return this.sets.find((s) => [...s.hidden].sort().join(',') === key)?.name ?? null
  }

  saveSet(name) {
    const clean = name.trim()
    if (!clean) return
    this.sets = this.sets.filter((s) => s.name !== clean)
    this.sets.push({ name: clean, hidden: [...this.hidden] })
    this.sets.sort((a, b) => a.name.localeCompare(b.name))
    this.active = clean
  }

  applySet(name) {
    const found = this.sets.find((s) => s.name === name)
    if (!found) return
    this.hidden = new Set(found.hidden)
    this.active = name
  }

  removeSet(name) {
    this.sets = this.sets.filter((s) => s.name !== name)
    if (this.active === name) this.active = null
  }
}

/** Counts nodes per matrix cell. */
export function cellCounts(nodes) {
  const out = new Map()
  for (const n of nodes) out.set(cell(n.type, n.stage), (out.get(cell(n.type, n.stage)) ?? 0) + 1)
  return out
}

/** The name box of each filter drawer, made once: redraws go around it, so focus and text survive. */
const nameBoxes = new WeakMap()

function nameBox(root) {
  let box = nameBoxes.get(root)
  if (!box) {
    const name = el('input', { type: 'text', placeholder: 'Name', 'aria-label': 'Filter name', class: 'name' })
    box = { name, bar: el('div', { class: 'setbar' }, [name]), save: null }
    name.addEventListener('keydown', (e) => e.key === 'Enter' && box.save())
    nameBoxes.set(root, box)
  }
  return box
}

function setBar(root, model, changed) {
  const box = nameBox(root)
  box.save = () => {
    if (!box.name.value.trim()) return
    model.saveSet(box.name.value)
    box.name.value = ''
    changed()
  }
  const select = el('select', { 'aria-label': 'Saved filter', onchange: (e) => { model.applySet(e.target.value); changed() } }, [
    el('option', { value: '', text: model.active ? 'Saved filters' : 'Unsaved filter' }),
    ...model.sets.map((s) => el('option', { value: s.name, text: s.name }))
  ])
  select.value = model.active ?? ''
  replaceAround(box.bar, box.name, [select], [
    iconButton('save', 'Save as a named filter', () => box.save()),
    iconButton('trash-2', 'Delete the selected saved filter', () => { if (model.active) model.removeSet(model.active); changed() },
      { disabled: model.active ? null : '' }),
    reachButton(model.reach, 'Filter', (reach) => { model.reach = reach; changed() })
  ])
  return box.bar
}

/** The art key each filter column shows when a theme has art (the first kind of the type). */
const COLUMN_ART = { realm: 'realm', structure: 'trunk', fact: 'fact', summary: 'summary', project: 'project', wave: 'wave', task: 'task', subtask: 'subtask', agent: 'session', subagent: 'sub' }

function columnButton(model, t, changed, art, theme) {
  const button = iconButton(t.glyph, `${t.label}: all or none`, () => { model.toggleGroup(model.column(t.id)); changed() })
  const node = sampleNode(COLUMN_ART[t.id], 'progress')
  const url = art?.imageUrl(node)
  if (url) button.replaceChildren(artImage(url, art.full ? null : { color: theme.structure, shape: 'circle' }))
  return button
}

function headerRow(model, changed, art, theme) {
  return el('tr', {}, [
    el('th', {}, [iconButton('check-check', 'All or none', () => { model.toggleGroup(model.all()); changed() })]),
    ...TYPES.map((t) => el('th', { scope: 'col' }, [columnButton(model, t, changed, art, theme)]))
  ])
}

function stageRow(model, stage, counts, theme, changed) {
  const head = el('th', { scope: 'row' }, [
    el('button', { class: 'rowhead', title: `${stage.label}: all or none`, onclick: () => { model.toggleGroup(model.row(stage.id)); changed() } },
      [swatch(theme[stage.id]), el('span', { text: stage.label })])
  ])
  const cells = TYPES.map((t) => {
    const n = counts.get(cell(t.id, stage.id)) ?? 0
    const box = el('input', {
      type: 'checkbox', 'aria-label': `${t.label}, ${stage.label}`, title: `${t.label}, ${stage.label}: ${n}`,
      onchange: () => { model.toggle(t.id, stage.id); changed() }
    })
    box.checked = model.isOn(t.id, stage.id)
    return el('td', { class: n ? '' : 'empty' }, [box])
  })
  return el('tr', {}, [head, ...cells])
}

/** Draws the filter drawer; `changed()` is called after every change (already applied to `model`). `art`: theme art or null. */
export function renderFilter(root, model, counts, theme, changed, art = null) {
  const table = el('table', { class: 'matrix' }, [
    el('thead', {}, [headerRow(model, changed, art, theme)]),
    el('tbody', {}, STAGES.map((s) => stageRow(model, s, counts, theme, changed)))
  ])
  keepFocus(root, () => replaceAround(root, setBar(root, model, changed), [], [table,
    el('p', { class: 'hint', text: 'Click a column icon, a state or the corner to switch a whole column, row or everything.' })]))
}
