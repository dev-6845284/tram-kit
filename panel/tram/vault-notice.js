// The notice after a vault switch in the panel: "Switched to <vault> · Undo", in a polite status
// region, gone after NOTICE_MS (kept while the pointer or focus is on it). Undo sets the previous
// value the same way the buttons do. The text and the trigger are pure functions for Node tests.
import { el } from './ui.js'

/** How long the notice stays: 5 minutes. */
export const NOTICE_MS = 5 * 60 * 1000

/** The vault buttons' values as the notice names them. */
export const SWITCH_NAMES = { auto: 'follow workspace', local: 'this computer', remote: 'SSH host' }

/** "Switched to SSH host", "Switched to this computer", "Switched to follow workspace". */
export function switchText(source) {
  return `Switched to ${SWITCH_NAMES[source] ?? source}`
}

/**
 * How the person switched, for the worker's log: a click with `detail` 0 came from the keyboard
 * (Enter or Space on the button), any other from a pointer; `trusted` is the event's `isTrusted`.
 */
export function switchTrigger(event, kind) {
  return { kind: kind ?? (event?.detail === 0 ? 'keyboard' : 'pointer'), trusted: event?.isTrusted === true }
}

export class VaultNotice {
  /** `root`: an always-present `role=status` region; `onUndo(previous, event)` switches back. */
  constructor(root, onUndo, ms = NOTICE_MS) {
    Object.assign(this, { root, onUndo, ms, timer: null, held: false })
    const hold = (on) => () => { this.held = on; on ? this.stop() : this.arm() }
    root.addEventListener('pointerenter', hold(true))
    root.addEventListener('pointerleave', hold(false))
    root.addEventListener('focusin', hold(true))
    root.addEventListener('focusout', (e) => { if (!root.contains(e.relatedTarget)) hold(false)() })
  }

  /** Shows the notice for a switch from `previous` to `next`. */
  show(previous, next) {
    const undo = el('button', { type: 'button', class: 'undo', text: 'Undo', title: `Back to ${SWITCH_NAMES[previous] ?? previous}` })
    undo.addEventListener('click', (event) => {
      this.hide()
      this.onUndo(previous, event)
    })
    this.root.replaceChildren(el('span', { text: `${switchText(next)} · ` }), undo)
    this.arm()
  }

  hide() {
    this.stop()
    this.held = false
    this.root.replaceChildren()  // the region stays (empty, no height) so the next notice is announced
  }

  stop() {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
  }

  arm() {
    this.stop()
    if (!this.held && this.root.firstChild) this.timer = setTimeout(() => this.hide(), this.ms)
  }
}

/** After `tram.source` (the Vault setting changed anywhere): reads it again and redraws the buttons when they show another value. */
export async function resyncSource(api, getStatus, apply) {
  const config = await api.plugin.request('tram.config', {}).catch(() => null)
  const status = getStatus()
  if (status && config?.source && config.source !== status.mode) apply({ ...status, mode: config.source })
}
