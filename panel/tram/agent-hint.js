// The graph notice for live agents the graph hides (agent-hint-model.js): "3 live agents hidden
// from the graph: unticked in the tree under Realm global." with Show agents, Why? and Hide. The
// root is a polite live region that stays in the page; it is redrawn only when its text changes,
// so agent status updates neither repeat the announcement nor take focus from its buttons.
import { agentRoots, hiddenAgents, hintText, shouldShow, showAgents, whyText } from './agent-hint-model.js'
import { el, icon, iconButton } from './ui.js'

const SHOWN_MS = 4000

export class AgentHint {
  /** `root`: the live region; `onShow()`: after Show agents, save the ticks and the filter and redraw (main.js). */
  constructor(root, { filter, selection, onShow }) {
    Object.assign(this, { root, filter, selection, onShow })
    this.dismissed = new Set()  // per panel session: hidden agents the user said not to mention
    this.signature = ''
    this.why = false
    this.timer = 0
  }

  /** After every redraw: recount the hidden live agents and show, change or clear the notice. */
  update(nodes, forest, highContrast = false) {
    this.last = [nodes, forest, highContrast]
    this.root.classList.toggle('hc', highContrast)
    if (this.timer) return  // the "now shown" line stays a moment
    this.hidden = hiddenAgents(nodes, this.filter, this.selection)
    if (!shouldShow(this.hidden, this.dismissed)) return this.draw('', null)
    const text = hintText(this.hidden, agentRoots(forest, this.hidden.byTicks))
    this.draw(text, () => this.box(text))
  }

  draw(signature, build) {
    if (signature === this.signature) return
    this.signature = signature
    this.root.replaceChildren(...(build ? [build()] : []))
  }

  box(text) {
    const whyId = 'agent-hint-why'
    const why = el('button', {
      type: 'button', class: 'ah-why', 'aria-expanded': String(this.why), 'aria-controls': whyId,
      title: 'Why are agents hidden?', onclick: () => this.toggleWhy()
    })
    why.textContent = 'Why?'
    return el('div', { class: 'ah-box' }, [
      el('div', { class: 'ah-line' }, [
        icon('bot'),
        el('p', { class: 'ah-text', text }),
        el('button', { type: 'button', class: 'ah-show', text: 'Show agents', onclick: () => this.show() }),
        why,
        iconButton('x', 'Hide this notice until another agent is hidden', () => this.dismiss(), { class: 'icon tiny ah-close' })
      ]),
      el('p', { id: whyId, class: 'ah-more', text: whyText(this.hidden, this.selection.pinned.size > 0 && this.selection.pinGlobal), hidden: this.why ? null : '' })
    ])
  }

  toggleWhy() {
    // In place, not redrawn: a redraw would read the whole notice out again.
    this.why = !this.why
    this.root.querySelector('.ah-why')?.setAttribute('aria-expanded', String(this.why))
    const more = this.root.querySelector('.ah-more')
    if (more) more.hidden = !this.why
  }

  show() {
    const n = this.hidden.keys.length
    showAgents(this.hidden, this.filter, this.selection)
    // The buttons go away: say what happened and keep focus in the notice, not on <body>.
    this.signature = ''
    this.draw('shown', () => el('div', { class: 'ah-box', tabindex: '-1' }, [
      el('div', { class: 'ah-line' }, [icon('bot'), el('p', { class: 'ah-text', text: `Showing ${n === 1 ? '1 agent' : `${n} agents`}.` })])
    ]))
    this.root.querySelector('.ah-box')?.focus()
    this.timer = setTimeout(() => { this.timer = 0; this.update(...this.last) }, SHOWN_MS)
    this.onShow()
  }

  dismiss() {
    for (const key of this.hidden.keys) this.dismissed.add(key)
    this.draw('', null)
  }
}
