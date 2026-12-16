// Copy brief: a button on task notes and to-do rows that copies a hand-off brief for a fresh agent.
// The worker answers `tram.brief` with TaskMem's own `tm task brief <id>` text (read-only; the same
// text as TaskMem's task_brief tool), or a synthetic brief in demo mode; the panel copies it as is.
import { copyText } from './copy.js'
import { iconButton } from './ui.js'

export const BRIEF_ICON = 'clipboard-list'
export const BRIEF_TITLE = 'Copy brief (hand-off text for an agent)'

/** Task notes and to-do rows get the button; other notes do not. */
export function hasBrief(node) {
  return node?.kind === 'task'
}

const askWorker = (key) => window.orca.plugin.request('tram.brief', { key })

/** What the footer or the list's live region says after a try: `view` is the worker's answer, `copied` the clipboard's. */
export function briefOutcome(view, copied) {
  if (!view?.text || view.error) return `Brief not copied: ${view?.error || 'TaskMem gave no brief'}`
  if (!copied) return 'Brief not copied: the clipboard refused it'
  if (view.truncated) return 'Brief copied (cut off: run tm task brief for the whole text)'
  return view.demo ? 'Brief copied (demo data)' : 'Brief copied'
}

/** Asks the worker for the brief of task `key` and copies it; resolves with the outcome to tell. */
export async function copyBrief(key, { request = askWorker, copy = copyText } = {}) {
  let view
  try {
    view = await request(key)
  } catch (error) {
    view = { key, text: '', error: error?.message ?? String(error) }
  }
  const copied = Boolean(view?.text) && !view.error ? await copy(view.text) : false
  return briefOutcome(view, copied)
}

/** The Copy brief button for `node` (null when it is not a task); `tell(text)` reports the outcome. */
export function briefButton(node, tell, props = {}, deps = {}) {
  if (!hasBrief(node)) return null
  let busy = false
  return iconButton(BRIEF_ICON, BRIEF_TITLE, async () => {
    if (busy) return
    busy = true
    try {
      tell(await copyBrief(node.key, deps))
    } finally {
      busy = false
    }
  }, { 'data-brief': node.key, ...props })
}
