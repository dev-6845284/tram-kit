// The to-do list beside the tree (read-only): open tasks grouped by project and wave, each row
// codename and title, state, progress, priority and size. Arrow keys move between rows, Enter
// opens the note as the tree does, `c` (or the row's copy button) copies the codename, the brief
// button copies TaskMem's hand-off brief (brief.js). A row whose
// agent Orca has placed shows its workspace name, a button that copies it (orca-links.js); Right
// and Left move between a row and its buttons.
import { colorKey, STAGES } from './style.js'
import { claimInfo } from './claim-model.js'
import { rowCount, scopeNote, TODO_FILTERS, todoGroups, todoScope } from './todo-model.js'
import { briefButton } from './brief.js'
import { copyText } from './copy.js'
import { el, iconButton, swatch } from './ui.js'
import { cssId } from './tree.js'

const MAX_ROWS = 2000
const EMPTY = { open: 'No open tasks.', progress: 'No task is in progress.', today: 'No task was finished today.' }

const todayLocal = () => {
  const now = new Date()
  const pad = (v) => String(v).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** What a screen reader says for a row: the visible text with its labels spelled out. */
export function rowLabel(row) {
  const n = row.node
  const stage = STAGES.find((s) => s.id === n.stage)?.label ?? n.state
  const parts = [row.codename ? `${row.codename}: ${row.rest}` : row.rest, stage]
  if (typeof n.progress === 'number') parts.push(`${n.progress}% done`)
  if (n.priority) parts.push(`priority ${n.priority}`)
  if (n.size) parts.push(`size ${n.size}`)
  const claim = claimInfo(n)
  if (claim) parts.push(claim.text)
  return parts.join(', ')
}

/** A held or reserved task (tram.graph/1.3): a short tag; the full line is its tooltip and in rowLabel. */
function claimTag(n) {
  const claim = claimInfo(n)
  return claim ? el('span', { class: `todo-tag claim ${claim.state}`, title: claim.title, text: claim.tag }) : null
}

export class TodoView {
  constructor(root, bar, { onSelect, onChange }) {
    Object.assign(this, { root, bar, onSelect, onChange })
    this.filter = 'open'
    this.query = ''
    this.selected = null
    this.forest = null
    this.keep = () => true
    this.theme = {}
    this.links = null
    this.rows = []
    this.focusKey = null
    this.live = el('div', { class: 'sr-only', role: 'status', 'aria-live': 'polite' })
    root.addEventListener('keydown', (e) => this.key(e))
    root.addEventListener('focusin', (e) => {
      const key = e.target.closest?.('[data-key]')?.dataset.key
      if (key) this.focusKey = key
    })
  }

  /** `ctx`: { forest, keep, theme, links (orca-links.js OrcaLinks) }; redraws when shown. */
  update(ctx) {
    Object.assign(this, ctx)
    // The High contrast setting: muted text and marks move to full contrast (tram.css .todo.hc).
    this.root.classList.toggle('hc', Boolean(this.theme?.highContrast))
    if (this.shown) this.render()
  }

  get shown() {
    return !this.root.closest('[hidden]')
  }

  setFilter(filter) {
    this.filter = filter
    this.onChange?.()
    this.render()
  }

  render() {
    this.renderBar()
    if (!this.forest) return void this.root.replaceChildren(el('p', { class: 'meta pad', text: 'Reading the vault…' }))
    const hadFocus = this.root.contains(document.activeElement)
    const groups = todoGroups(this.forest, { filter: this.filter, query: this.query, keep: this.keep, today: todayLocal() })
    this.rows = groups.flatMap((g) => g.rows).slice(0, MAX_ROWS)
    this.count.textContent = `${rowCount(groups)} ${rowCount(groups) === 1 ? 'task' : 'tasks'}`
    const shown = new Set(this.rows.map((r) => r.key))
    if (!shown.has(this.focusKey)) this.focusKey = shown.has(this.selected) ? this.selected : this.rows[0]?.key ?? null
    const scope = scopeNote(todoScope(this.forest, this.keep))
    const body = [el('p', { class: 'meta todo-scope', text: scope.text }), ...groups.map((g, i) => this.groupEl(g, groups[i - 1], shown))]
    if (!this.rows.length && !scope.empty) body.push(el('p', { class: 'meta pad', text: this.query ? `No task matches “${this.query}”.` : EMPTY[this.filter] }))
    this.root.replaceChildren(...body, this.live)
    if (hadFocus) this.focusRow(this.focusKey, false)
  }

  groupEl(group, before, shown) {
    const project = group.project?.title ?? 'No project'
    const newProject = !before || before.project?.key !== group.project?.key
    const rows = group.rows.filter((r) => shown.has(r.key))
    const waveTitle = group.wave?.title ?? 'Not in a wave'
    return el('section', { class: 'todo-group', 'aria-label': `${project}, ${waveTitle}` }, [
      newProject ? el('h3', { class: 'todo-project', text: project }) : null,
      el('h4', { class: 'todo-wave' }, [el('span', { text: waveTitle }), el('span', { class: 'count', text: String(rows.length) })]),
      el('ul', { class: 'todo-list', role: 'list' }, rows.map((r) => this.rowEl(r)))
    ])
  }

  rowEl(row) {
    const n = row.node
    const color = this.theme[colorKey(n)] ?? this.theme.text
    const stage = STAGES.find((s) => s.id === n.stage)?.label ?? n.state
    const open = el('button', {
      type: 'button', class: 'todo-open', 'data-key': row.key, id: `td-${cssId(row.key)}`, 'aria-label': rowLabel(row),
      'aria-current': row.key === this.selected ? 'true' : null, tabindex: row.key === this.focusKey ? '0' : '-1',
      style: `padding-left:${(6 + row.depth * 14) / 12}rem`, onclick: () => this.onSelect(row.key)
    }, [
      el('span', { class: 'todo-line', 'aria-hidden': 'true' }, [
        row.codename ? el('span', { class: 'todo-code', text: row.codename }) : null,
        el('span', { class: 'todo-title', text: row.rest })
      ]),
      el('span', { class: 'todo-meta', 'aria-hidden': 'true' }, [
        el('span', { class: 'todo-stage' }, [swatch(color), el('span', { text: stage })]),
        typeof n.progress === 'number' ? progressEl(n.progress) : null,
        n.priority ? el('span', { class: 'todo-tag', text: n.priority }) : null,
        n.size ? el('span', { class: 'todo-tag size', text: n.size }) : null,
        claimTag(n)
      ])
    ])
    const copy = row.codename
      ? iconButton('copy', `Copy codename ${row.codename}`, () => void this.copy(row), { class: 'icon tiny todo-act todo-copy', tabindex: '-1', 'data-key': row.key })
      : null
    const workspace = this.links?.workspaceChip(n, { compact: true, class: 'ws-chip compact todo-act todo-ws', tabindex: '-1', 'data-key': row.key }) ?? null
    const brief = briefButton(n, (text) => this.say(text), { class: 'icon tiny todo-act todo-brief', tabindex: '-1', 'data-key': row.key })
    return el('li', { class: `todo-row${row.key === this.selected ? ' sel' : ''}${n.stage === 'done' ? ' done' : ''}` }, [open, workspace, copy, brief])
  }

  async copy(row) {
    if (!row?.codename) return void this.say('This task has no codename.')
    const ok = await copyText(row.codename)
    this.say(ok ? `Copied ${row.codename}` : `Could not copy ${row.codename}`)
  }

  say(text) {
    this.live.textContent = text
  }

  /** Marks `key` as the open note (tree, graph or this list picked it) without moving focus. */
  reveal(key) {
    this.selected = key
    if (key && this.rows.some((r) => r.key === key)) this.focusKey = key
    if (!this.shown) return
    this.render()
    this.root.querySelector(`#td-${cssId(key ?? '')}`)?.scrollIntoView({ block: 'nearest' })
  }

  focusRow(key, scroll = true) {
    const button = key ? this.root.querySelector(`#td-${cssId(key)}`) : null
    if (!button) return
    for (const b of this.root.querySelectorAll('.todo-open[tabindex="0"]')) b.tabIndex = -1
    button.tabIndex = 0
    this.focusKey = key
    button.focus({ preventScroll: !scroll })
    if (scroll) button.scrollIntoView({ block: 'nearest' })
  }

  key(e) {
    if (e.target.closest('input')) return
    const at = this.rows.findIndex((r) => r.key === this.focusKey)
    const go = (i) => this.focusRow(this.rows[Math.max(0, Math.min(this.rows.length - 1, i))]?.key)
    const actions = {
      ArrowDown: () => go(at + 1),
      ArrowUp: () => go(at - 1),
      Home: () => go(0),
      End: () => go(this.rows.length - 1),
      ArrowRight: () => sideways(e.target, 1),
      ArrowLeft: () => sideways(e.target, -1),
      c: () => void this.copy(this.rows[at])
    }
    if (!actions[e.key] || e.ctrlKey || e.metaKey || e.altKey) return
    e.preventDefault()
    actions[e.key]()
  }

  /** The bar is built once (re-adding the search box would drop its focus); renders only update it. */
  renderBar() {
    if (!this.search) this.buildBar()
    for (const b of this.filters.children) b.setAttribute('aria-checked', String(b.dataset.filter === this.filter))
  }

  buildBar() {
    this.filters = el('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Show tasks' }, TODO_FILTERS.map((f) =>
      el('button', { type: 'button', role: 'radio', 'data-filter': f.id, text: f.label, onclick: () => this.setFilter(f.id) })))
    this.search = el('input', { type: 'search', class: 'todo-search', placeholder: 'Search to-dos', 'aria-label': 'Search to-dos', autocomplete: 'off' })
    this.search.addEventListener('input', () => { this.query = this.search.value; this.render() })
    this.search.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' && this.rows.length) { e.preventDefault(); this.focusRow(this.focusKey ?? this.rows[0].key) }
      else if (e.key === 'Escape' && this.search.value) { e.stopPropagation(); this.search.value = this.query = ''; this.render() }
    })
    this.count = el('span', { class: 'meta todo-count' })
    this.bar.replaceChildren(this.filters, this.search, this.count)
  }
}

/** Right and Left along a row: its open button, then each action button (workspace, copy, brief). */
function sideways(target, step) {
  const row = target.closest('.todo-row')
  if (!row) return
  const stops = [row.querySelector('.todo-open'), ...row.querySelectorAll('.todo-act')].filter(Boolean)
  stops[stops.indexOf(target) + step]?.focus()
}

function progressEl(value) {
  const pct = Math.max(0, Math.min(100, Math.round(value)))
  return el('span', { class: 'todo-progress' }, [
    el('span', { class: 'bar-track' }, [el('span', { class: 'bar-fill', style: `width:${pct}%` })]),
    el('span', { text: `${pct}%` })
  ])
}

