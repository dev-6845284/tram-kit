// The hierarchy the tree shows, built from each node's `tree_parent`, and the tree's checkboxes:
// which notes are ticked, named selection sets, and the Orca project a set belongs to. Pure
// apart from storage; tests run it in Node.
import { readBig, writeBig } from './big-store.js'

const KIND_RANK = {
  realm: 0, core: 1, project: 2, wave: 3, trunk: 4, branch: 5, task: 6, summary: 7, tsummary: 8, fact: 9,
  session: 10, sub: 11
}
const STORE_KEY = 'selection'

function compareNodes(a, b) {
  const chain = a.kind === 'wave' && b.kind === 'wave' ? a.depth - b.depth : 0
  return chain || a.order - b.order || (KIND_RANK[a.kind] ?? 50) - (KIND_RANK[b.kind] ?? 50) || a.title.localeCompare(b.title)
}

/** The parent shown: `tree_parent`, but a wave chained under waves sits flat under the chain's project. */
function shownParent(node, byKey) {
  let parent = node.tree_parent ? byKey.get(node.tree_parent) : undefined
  if (node.kind === 'wave') {
    const seen = new Set()
    while (parent && parent.kind === 'wave' && !seen.has(parent.key)) {
      seen.add(parent.key)
      parent = parent.tree_parent ? byKey.get(parent.tree_parent) : undefined
    }
  }
  return parent ? parent.key : null
}

export class Forest {
  constructor(nodes) {
    this.byKey = new Map(nodes.map((n) => [n.key, n]))
    this.parent = new Map()
    this.kids = new Map()
    this.roots = []
    for (const node of nodes) {
      const p = shownParent(node, this.byKey)
      this.parent.set(node.key, p)
      if (p === null) this.roots.push(node)
      else if (this.kids.has(p)) this.kids.get(p).push(node)
      else this.kids.set(p, [node])
    }
    this.roots.sort(compareNodes)
    for (const list of this.kids.values()) list.sort(compareNodes)
  }

  children(key) {
    return this.kids.get(key) ?? []
  }

  /** Ancestors of `key`, root first (without `key`). */
  ancestors(key) {
    const out = []
    const seen = new Set([key])
    let p = this.parent.get(key)
    while (p && !seen.has(p)) {
      seen.add(p)
      out.unshift(p)
      p = this.parent.get(p)
    }
    return out
  }

  /** `key` and everything below it. */
  subtree(key) {
    const out = []
    const stack = [key]
    const seen = new Set()
    while (stack.length) {
      const k = stack.pop()
      if (seen.has(k)) continue
      seen.add(k)
      out.push(k)
      for (const c of this.children(k)) stack.push(c.key)
    }
    return out
  }

  /** For each node: does it or anything below it pass `test`? */
  anyBelow(test) {
    const memo = new Map()
    const visit = (node) => {
      if (memo.has(node.key)) return memo.get(node.key)
      memo.set(node.key, false)
      let hit = test(node)
      for (const c of this.children(node.key)) hit = visit(c) || hit
      memo.set(node.key, hit)
      return hit
    }
    for (const r of this.roots) visit(r)
    return memo
  }
}

/** Ticked notes (stored as the unticked ones), named selection sets and their Orca projects. */
export class Selection {
  /** `onError(error)`: a save or load failed (main.js shows and logs it); saves never fail silently. */
  constructor(storage, { onError = () => {} } = {}) {
    this.storage = storage
    this.onError = onError
    this.scope = 'vault'
    this.ready = false  // the stored value was read (or there was none): only then may save() write
    this.extra = {}     // fields a newer version stored, written back unchanged
    this.writing = null
    this.queued = false
    this.off = new Set()
    this.sets = []
    this.active = null
    this.reach = 'graph'
    // Realm global always selected (default on): `pinned` keys count as ticked whatever `off`
    // says, so untick-all, unticking a parent or a saved set never hides them. `off` and saved
    // sets keep only what the user ticked; the pin is laid on top.
    this.pinGlobal = true
    this.pinned = new Set()
  }

  /** Storage key: the demo's ticks and sets never touch the vault's (DEMO MODE). */
  get key() {
    return this.scope === 'demo' ? `${STORE_KEY}.demo` : STORE_KEY
  }

  /**
   * Reads the stored selection (plain or split, big-store.js), tolerating older and newer shapes.
   * When storage cannot be read, `ready` stays false and save() refuses to write, so a failed read
   * never replaces the saved sets with an empty selection.
   */
  async load() {
    const scope = this.scope
    let saved
    try {
      saved = await readBig(this.storage, this.key).catch(() => readBig(this.storage, this.key))
    } catch (error) {
      if (scope === this.scope) this.onError(error)
      return this
    }
    if (scope !== this.scope) return this  // switched to the demo (or back) meanwhile
    this.apply(saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {})
    this.ready = true
    return this
  }

  apply(saved) {
    const { off, sets, active, reach, pinGlobal, ...extra } = saved
    this.extra = extra
    this.off = new Set(Array.isArray(off) ? off : [])
    this.sets = Array.isArray(sets) ? sets.filter((s) => s && typeof s.name === 'string' && s.name && Array.isArray(s.off)) : []
    this.active = this.sets.some((s) => s.name === active) ? active : null
    this.reach = ['both', 'graph', 'tree'].includes(reach) ? reach : 'graph'
    this.pinGlobal = typeof pinGlobal === 'boolean' ? pinGlobal : true
  }

  /** Writes the selection; saves made while one is being written are folded into one more write. */
  save() {
    if (this.writing) {
      this.queued = true
      return this.writing
    }
    this.writing = (this.ready ? this.write() : this.recover()).finally(() => {
      this.writing = null
      if (this.queued) {
        this.queued = false
        void this.save()
      }
    })
    return this.writing
  }

  async write() {
    const data = { ...this.extra, off: [...this.off], sets: this.sets, active: this.active, reach: this.reach, pinGlobal: this.pinGlobal }
    try {
      await writeBig(this.storage, this.key, data)
      return true
    } catch (error) {
      this.onError(error)
      return false
    }
  }

  /**
   * Saving after a failed read: reads the stored value first and keeps its saved sets (the ones
   * made in this panel win by name), so what was stored is never overwritten unseen.
   */
  async recover() {
    let saved
    try {
      saved = await readBig(this.storage, this.key)
    } catch (error) {
      this.onError(error)
      return false
    }
    const mine = { off: [...this.off], sets: this.sets, active: this.active, reach: this.reach, pinGlobal: this.pinGlobal }
    this.apply(saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {})
    const names = new Set(mine.sets.map((s) => s.name))
    const sets = [...this.sets.filter((s) => !names.has(s.name)), ...mine.sets].sort((a, b) => a.name.localeCompare(b.name))
    Object.assign(this, mine, { sets, off: new Set(mine.off), ready: true })
    return this.write()
  }

  /** Switches between the vault's selection and the demo's: finishes a pending save, then reads the other. */
  async useScope(scope) {
    if (scope === this.scope) return false
    while (this.writing) await this.writing
    this.scope = scope
    this.ready = false
    this.apply({})
    await this.load()
    return true
  }

  appliesTo(view) {
    return this.reach === 'both' || this.reach === view
  }

  isOn(key) {
    return !this.off.has(key) || this.isPinned(key)
  }

  /** Kept ticked by Realm global always selected (pinned keys come from agent-hint-model.js pinnedKeys). */
  isPinned(key) {
    return this.pinGlobal && this.pinned.has(key)
  }

  /** 'on', 'off' or 'mixed' for every node, from its own tick and everything below it. */
  states(forest) {
    const out = new Map()
    const visit = (node) => {
      let on = this.isOn(node.key) ? 1 : 0
      let off = 1 - on
      for (const c of forest.children(node.key)) {
        const s = visit(c)
        on += s.on
        off += s.off
      }
      out.set(node.key, { on, off })
      return { on, off }
    }
    for (const r of forest.roots) visit(r)
    const label = new Map()
    for (const [key, { on, off }] of out) label.set(key, off === 0 ? 'on' : on === 0 ? 'off' : 'mixed')
    return label
  }

  /** Ticks or unticks `key` and everything below it: a fully ticked branch is unticked, else ticked. */
  toggle(forest, key) {
    const keys = forest.subtree(key)
    const allOn = keys.every((k) => this.isOn(k))
    for (const k of keys) {
      if (allOn) this.off.add(k)
      else this.off.delete(k)
    }
    this.active = this.matchingSet()
  }

  setAll(forest, on) {
    this.off = on ? new Set() : new Set(forest.byKey.keys())
    this.active = this.matchingSet()
  }

  matchingSet() {
    const key = [...this.off].sort().join(',')
    return this.sets.find((s) => [...s.off].sort().join(',') === key)?.name ?? null
  }

  saveSet(name, project = null) {
    const clean = name.trim()
    if (!clean) return
    const old = this.sets.find((s) => s.name === clean)
    this.sets = this.sets.filter((s) => s.name !== clean)
    this.sets.push({ ...old, name: clean, off: [...this.off], project: project ?? old?.project ?? null })
    this.sets.sort((a, b) => a.name.localeCompare(b.name))
    this.active = clean
  }

  applySet(name) {
    const found = this.sets.find((s) => s.name === name)
    if (!found) return false
    this.off = new Set(found.off)
    this.active = name
    return true
  }

  removeSet(name) {
    this.sets = this.sets.filter((s) => s.name !== name)
    if (this.active === name) this.active = null
  }

  /** Links the active set to an Orca project (or unlinks it with null); one set per project. */
  linkActive(project) {
    const set = this.sets.find((s) => s.name === this.active)
    if (!set) return
    if (project) for (const s of this.sets) if (s.project?.id === project.id) s.project = null
    set.project = project ? { id: project.id, name: project.name } : null
  }

  forProject(projectId) {
    return this.sets.find((s) => s.project?.id === projectId) ?? null
  }
}

/**
 * The link button of the tree bar: whether it can link the chosen saved selection to the focused
 * Orca project, and a title that says why not. `access` is false only when Orca withholds
 * `workspace:read` (the worker's `workspace` flag); unknown (before the first context) counts as yes.
 */
export function linkState({ active, project, access }) {
  const missing = []
  if (access === false) missing.push('TRAM Kit has no workspace access in Orca (workspace:read), so it cannot see your projects')
  else if (!project) missing.push('no Orca project detected: open a workspace of a project in Orca (a folder workspace has none)')
  if (!active) missing.push('choose a saved selection, or save this one under a name, first')
  if (!missing.length) return { enabled: true, title: `Link to Orca project ${project.name}: applied when you switch to it` }
  return { enabled: false, title: `Cannot link to an Orca project: ${missing.join('; ')}` }
}
