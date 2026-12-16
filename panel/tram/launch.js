// The Health checklist's DOM (model: launch-model.js). A verdict line, then groups, each a disclosure button
// (its light, name and go count) over compact check rows; a row is a disclosure button too (light, short
// name, short value) that opens to "What this means", "How to fix" (commands with a copy button) and the
// details: lines, or the facts TaskMem flagged (a fact opens its note). Groups with a problem start open,
// rows start closed. Every light is a glyph in a shape; the state is in each button's name for screen readers.
import { LIGHTS, checkLabel, groupLabel } from './launch-model.js'
import { copyText } from './copy.js'
import { cssId } from './tree.js'
import { el, icon, iconButton } from './ui.js'

const MAX_FACTS = 500
const MAX_REASONS = 3

/** The light: a glyph in a shape (both from the light's kind), hidden from screen readers (the name says it). */
export function lightEl(light) {
  return el('span', { class: `lc-light ${light}`, 'aria-hidden': 'true' }, [el('span', { class: 'lc-glyph', text: LIGHTS[light]?.glyph ?? '?' })])
}

/** What a screen reader says for a fact: the title, the problem type, then each reason. */
export function factLabel(check, row) {
  return [row.node.title || row.node.key, check.name, ...row.problems.map((p) => p.detail || p.target)].join(', ')
}

export class Checklist {
  /** `onSelect(key)` opens a fact's note; `redraw()` draws the list again after a toggle. */
  constructor({ onSelect, redraw }) {
    Object.assign(this, { onSelect, redraw })
    this.groupOpen = new Map()  // the person's choice per group; else open when it has a problem
    this.rowOpen = new Set()
    this.selected = null
    this.said = el('span', { class: 'meta lc-said', role: 'status' })
  }

  /** The tab's content for `model` (already narrowed by search when `query` is set). */
  render(model, groups, query) {
    const verdict = el('div', { class: `lc-verdict ${model.verdict.light}` }, [
      lightEl(model.verdict.light), el('span', { class: 'lc-verdict-text', text: model.verdict.text })
    ])
    const note = el('p', { class: 'meta lc-note', text: 'Read-only: fix in TaskMem, then refresh.' })
    const body = groups.map((g) => this.groupEl(g, query))
    if (query && !groups.length) body.push(el('p', { class: 'meta pad', text: `No check matches “${query}”.` }))
    return [verdict, note, ...body, this.said]
  }

  isOpen(group, query) {
    if (query) return true
    return this.groupOpen.get(group.id) ?? group.problem
  }

  groupEl(group, query) {
    const open = this.isOpen(group, query)
    const id = `lcg-${group.id}`
    const head = el('button', {
      type: 'button', class: 'lc-head', 'aria-expanded': String(open), 'aria-controls': id, 'data-nav': `g:${group.id}`,
      'aria-label': groupLabel(group), onclick: () => { this.groupOpen.set(group.id, !open); this.redraw() }
    }, [
      icon(open ? 'chevron-down' : 'chevron-right'), lightEl(group.light),
      el('span', { class: 'lc-name', text: group.name }), el('span', { class: 'lc-count', text: `${group.go}/${group.total}` })
    ])
    const list = open ? el('ul', { class: 'lc-list', id, role: 'list' }, group.checks.map((c) => this.checkEl(c))) : null
    return el('section', { class: `lc-group ${group.light}`, 'aria-label': group.name }, [el('h3', { class: 'lc-h' }, [head]), list])
  }

  checkEl(check) {
    const open = Boolean(check.matched) || this.rowOpen.has(check.id)
    const id = `lcc-${cssId(check.id)}`
    const row = el('button', {
      type: 'button', class: 'lc-row', 'aria-expanded': String(open), 'aria-controls': id, 'data-nav': `c:${check.id}`,
      'aria-label': checkLabel(check),
      onclick: () => { if (open) this.rowOpen.delete(check.id); else this.rowOpen.add(check.id); this.redraw() }
    }, [
      icon(open ? 'chevron-down' : 'chevron-right'), lightEl(check.light),
      el('span', { class: 'lc-name', text: check.name }), el('span', { class: 'lc-value', text: check.value })
    ])
    return el('li', { class: `lc-check ${check.light}` }, [row, open ? this.detailEl(check, id) : null])
  }

  detailEl(check, id) {
    const parts = []
    if (check.means) parts.push(el('h4', { class: 'lc-label', text: 'What this means' }), el('p', { class: 'lc-means', text: check.means }))
    if (check.fix?.length) parts.push(el('h4', { class: 'lc-label', text: 'How to fix' }), el('ol', { class: 'lc-fix' }, check.fix.map((s) => this.stepEl(s))))
    if (check.lines?.length) parts.push(el('ul', { class: 'lc-lines', role: 'list' }, check.lines.map((l) => el('li', { text: l.text }))))
    if (check.facts?.length) parts.push(this.factsEl(check))
    if (!parts.length) parts.push(el('p', { class: 'meta', text: check.light === 'go' ? 'Nothing to do.' : 'No details.' }))
    return el('div', { class: 'lc-detail', id }, parts)
  }

  stepEl(step) {
    if (!step.cmd) return el('li', { text: step.text })
    const copy = async () => { this.said.textContent = (await copyText(step.cmd)) ? `Copied: ${step.cmd}` : 'Could not copy the command' }
    return el('li', {}, [
      el('span', { text: step.text }),
      el('span', { class: 'lc-cmd' }, [el('code', { text: step.cmd }), iconButton('copy', `Copy the command: ${step.cmd}`, () => void copy())])
    ])
  }

  factsEl(check) {
    const shown = check.facts.slice(0, MAX_FACTS)
    const items = shown.map((r) => this.factEl(check, r))
    if (check.facts.length > shown.length) items.push(el('li', { class: 'meta pad', text: `and ${check.facts.length - shown.length} more: search to narrow` }))
    return el('ul', { class: 'todo-list lc-facts', role: 'list', 'aria-label': `${check.name}: facts` }, items)
  }

  factEl(check, row) {
    const n = row.node
    const reasons = row.problems.slice(0, MAX_REASONS).map((p) => p.detail || p.target)
    if (row.problems.length > MAX_REASONS) reasons.push(`and ${row.problems.length - MAX_REASONS} more`)
    const sel = n.key === this.selected
    const open = el('button', {
      type: 'button', class: 'todo-open', 'data-nav': `f:${row.key}`, 'data-fact': n.key, id: `hl-${cssId(row.key)}`,
      'aria-label': factLabel(check, row), 'aria-current': sel ? 'true' : null, onclick: () => this.onSelect(n.key)
    }, [
      el('span', { class: 'todo-line', 'aria-hidden': 'true' }, [
        el('span', { class: 'todo-title', text: n.title || n.key }), n.realm ? el('span', { class: 'todo-tag', text: n.realm }) : null
      ]),
      ...reasons.map((text) => el('span', { class: 'todo-meta health-reason', 'aria-hidden': 'true', text }))
    ])
    return el('li', { class: `todo-row${sel ? ' sel' : ''}${check.light === 'info' ? ' done' : ''}` }, [open])
  }
}
