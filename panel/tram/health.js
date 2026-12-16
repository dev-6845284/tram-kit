// The Health tab beside the tree (read-only): a launch-control checklist (launch.js, launch-model.js) of the
// agents' setup, the vault and source, and memory health (dead links, missing files, superseded or duplicate
// facts, links to closed work). Arrow keys, Home and End move between its buttons; a flagged fact opens its
// note as the tree does. TRAM never writes: fixing happens in TaskMem.
import { healthCounts } from './health-model.js'
import { launchModel, searchChecks, tally } from './launch-model.js'
import { Checklist } from './launch.js'
import { el } from './ui.js'

export class HealthView {
  constructor(root, bar, { onSelect }) {
    Object.assign(this, { root, bar })
    this.query = ''
    this.forest = null
    this.status = null
    this.theme = {}
    this.list = new Checklist({ onSelect, redraw: () => this.render() })
    root.addEventListener('keydown', (e) => this.key(e))
  }

  /** `ctx`: { forest, status (the worker's Status: stats, agents, split, producer), theme }; redraws when shown. */
  update(ctx) {
    if ('forest' in ctx) this.forest = ctx.forest
    if ('status' in ctx) this.status = ctx.status ?? null
    if ('theme' in ctx) this.theme = ctx.theme
    this.root.classList.toggle('hc', Boolean(this.theme?.highContrast))
    if (this.shown) this.render()
  }

  get shown() {
    return !this.root.closest('[hidden]')
  }

  /** Every node of the current export (the forest holds them all, whatever the filter). */
  nodes() {
    return this.forest ? [...this.forest.byKey.values()] : []
  }

  counts() {
    return healthCounts(this.nodes())
  }

  render() {
    this.renderBar()
    if (!this.forest) return void this.root.replaceChildren(el('p', { class: 'meta pad', text: 'Reading the vault…' }))
    const active = this.root.contains(document.activeElement) ? document.activeElement : null
    const nav = active?.dataset?.nav ?? null
    const model = launchModel({ nodes: this.nodes(), status: this.status })
    const t = tally(model.groups.flatMap((g) => g.checks))
    this.count.textContent = `${t.go}/${t.total} go`
    this.root.replaceChildren(...this.list.render(model, searchChecks(model.groups, this.query), this.query.trim()))
    if (active) (this.navButton(nav) ?? this.navs()[0])?.focus({ preventScroll: true })
  }

  navs() {
    return [...this.root.querySelectorAll('[data-nav]')]
  }

  navButton(nav) {
    return nav ? this.navs().find((b) => b.dataset.nav === nav) ?? null : null
  }

  /** Marks `key` as the open note (tree, graph or this list picked it) without moving focus. */
  reveal(key) {
    this.list.selected = key
    if (!this.shown) return
    this.render()
    if (key) this.root.querySelector(`[data-fact="${CSS.escape(key)}"]`)?.scrollIntoView({ block: 'nearest' })
  }

  key(e) {
    const navs = this.navs()
    const at = navs.indexOf(document.activeElement)
    if (at < 0 && !['Home', 'End'].includes(e.key)) return
    const go = (i) => navs[Math.max(0, Math.min(navs.length - 1, i))]?.focus()
    const actions = { ArrowDown: () => go(at + 1), ArrowUp: () => go(at - 1), Home: () => go(0), End: () => go(navs.length - 1) }
    if (!actions[e.key] || e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input')) return
    e.preventDefault()
    actions[e.key]()
  }

  /** The bar is built once (re-adding the search box would drop its focus); renders only update it. */
  renderBar() {
    if (this.search) return
    this.search = el('input', { type: 'search', class: 'todo-search', placeholder: 'Search checks and facts', 'aria-label': 'Search health checks', autocomplete: 'off' })
    this.search.addEventListener('input', () => { this.query = this.search.value; this.render() })
    this.search.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' && this.navs().length) { e.preventDefault(); this.navs()[0].focus() }
      else if (e.key === 'Escape' && this.search.value) { e.stopPropagation(); this.search.value = this.query = ''; this.render() }
    })
    this.count = el('span', { class: 'meta todo-count' })
    this.bar.replaceChildren(this.search, this.count)
  }
}
