// The tree pane's views: the hierarchy tree, the to-do list (todo.js) and the memory health list
// (health.js), switched by the Tree | To-do | Health tabs. The last-chosen view and list filter are
// kept in the plugin's own storage.
import { TodoView } from './todo.js'
import { TODO_FILTERS } from './todo-model.js'
import { HealthView } from './health.js'
import { tabLabel, tabText } from './health-model.js'
import { stepsLeft } from './setup-model.js'

const STORE_KEY = 'layout.listView'
export const LIST_MODES = ['tree', 'todo', 'health']

export class TodoMode {
  constructor(api, $, { onSelect }) {
    this.api = api
    this.$ = $
    this.mode = 'tree'
    this.view = new TodoView($('todo'), $('todo-bar'), { onSelect, onChange: () => this.save() })
    this.health = new HealthView($('health'), $('health-bar'), { onSelect })
    this.tabs = [...$('list-tabs').querySelectorAll('[role="tab"]')]
    for (const tab of this.tabs) tab.addEventListener('click', () => this.setMode(tab.dataset.mode))
    $('list-tabs').addEventListener('keydown', (e) => this.tabKey(e))
  }

  async load() {
    const saved = await this.api.storage.get(STORE_KEY).catch(() => null)
    if (TODO_FILTERS.some((f) => f.id === saved?.filter)) this.view.filter = saved.filter
    this.setMode(LIST_MODES.includes(saved?.mode) ? saved.mode : 'tree', false)
    return this
  }

  save() {
    void this.api.storage.set(STORE_KEY, { mode: this.mode, filter: this.view.filter }).catch(() => {})
  }

  setMode(mode, save = true) {
    this.mode = mode
    for (const tab of this.tabs) {
      const on = tab.dataset.mode === mode
      tab.setAttribute('aria-selected', String(on))
      tab.tabIndex = on ? 0 : -1
    }
    this.$('tree-view').hidden = mode !== 'tree'
    this.$('todo-view').hidden = mode !== 'todo'
    this.$('health-view').hidden = mode !== 'health'
    if (mode === 'todo') this.view.render()
    if (mode === 'health') this.health.render()
    if (save) this.save()
  }

  /** Arrow keys, Home and End move between the tabs and switch (the tabs pattern). */
  tabKey(e) {
    const at = this.tabs.findIndex((t) => t.dataset.mode === this.mode)
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: this.tabs.length - 1 }[e.key]
    if (to === undefined) return
    e.preventDefault()
    const tab = this.tabs[(to + this.tabs.length) % this.tabs.length]
    this.setMode(tab.dataset.mode)
    tab.focus()
  }

  /** `ctx` as TodoView.update takes it, plus `status` (the worker's Status) for the Health checklist. */
  update(ctx) {
    this.view.update(ctx)
    this.health.update({ forest: ctx.forest, status: ctx.status ?? null, theme: ctx.theme })
    const counts = this.health.counts()
    const steps = stepsLeft(ctx.status?.agents)
    const tab = this.$('tab-health')
    tab.textContent = tabText(counts, steps)
    tab.setAttribute('aria-label', tabLabel(counts, steps))
  }

  reveal(key) {
    this.view.reveal(key)
    this.health.reveal(key)
  }
}
