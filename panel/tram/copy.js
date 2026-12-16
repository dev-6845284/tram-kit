// Copying text from the panel (to-do codenames, workspace names).
import { el } from './ui.js'

/** Copies text: the async clipboard API, else a hidden textarea and execCommand (older webviews). */
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const area = el('textarea', { class: 'hidden-file', 'aria-hidden': 'true' })
    area.value = text
    document.body.append(area)
    area.select()
    const ok = document.execCommand?.('copy') ?? false
    area.remove()
    return ok
  }
}
