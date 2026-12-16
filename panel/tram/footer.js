// The footer (status line and the vault-split warning) and the header's vault buttons. The text is
// made by pure functions (statusLine, vaultOptions) so Node tests can check it without a DOM.
import { el, iconRadios, VAULT_MODES } from './ui.js'

/**
 * The footer's status line. `info`: { status, loadError, firstLoad, shown, total, arranging, notice, compat },
 * with `shown`/`total` the notes the graph shows and has, `arranging` while the layout runs.
 */
export function statusLine(info) {
  const s = info.status
  // The worker's note when the TaskMem command, vault or SSH host changed while it ran (source-log.ts).
  const change = typeof s?.sourceChange === 'string' && s.sourceChange ? ` · ${s.sourceChange}` : ''
  if (info.loadError) return `Could not load the graph: ${info.loadError}${change}`
  // Not "0 of 0 notes" while the first read is still running.
  if (!s || s.phase !== 'ready' || !s.stats || info.firstLoad) return (s?.phase === 'ready' || !s?.message ? 'Reading the vault…' : s.message) + change
  const time = s.generated ? new Date(s.generated).toLocaleTimeString() : ''
  const layout = info.arranging ? ' · arranging…' : ''
  if (s.demo) return `Demo data: synthetic notes, not a TaskMem vault · ${info.shown} of ${info.total} notes in the graph${layout}${info.notice ? ` · ${info.notice}` : ''}`
  return `${info.shown} of ${info.total} notes in the graph · read ${time}${s.sshHost ? ` from ${s.sshHost}` : ''}${change}${layout}${info.notice ? ` · ${info.notice}` : ''}${info.compat ? ` · ${info.compat}` : ''}`
}

/** The status's vault-split warning ({ level, text }), or null. */
export function splitOf(status) {
  const split = status?.split
  return split && typeof split.text === 'string' && split.text ? split : null
}

/** Fills the footer: the status line, and the split warning above it (an always-present polite live region, empty when none). */
export function renderFooter(statusRoot, splitRoot, info) {
  statusRoot.textContent = statusLine(info)
  const split = splitOf(info.status)
  const text = split ? `Vault split: ${split.text}.` : ''
  if (splitRoot.dataset.text === text) return  // unchanged: no repeat announcement
  splitRoot.dataset.text = text
  splitRoot.dataset.level = split?.level ?? ''
  splitRoot.title = text
  splitRoot.replaceChildren(...(split ? [el('span', { class: 'split-mark', 'aria-hidden': 'true', text: '⚠︎' }), el('span', { text })] : []))
}

/** The vault buttons' labels: which vault `auto` picked and, while agents write elsewhere, why. */
export function vaultOptions(status) {
  const now = status?.source === 'remote' ? `the SSH host ${status.sshHost}` : status?.source === 'local' ? 'this computer' : 'none yet'
  const split = splitOf(status)
  const warn = split ? ` Warning: ${split.text}.` : ''
  return VAULT_MODES.map((m) => ({ ...m, label: `${m.label}. Reading: ${now}.${warn}` }))
}

/** The vault toggle: which vault to read; `onPick(source, event)` for another one (the click, for its trigger). Marked as a warning while the vault is split. */
export function renderVaultMode(root, status, onPick) {
  const mode = status?.mode ?? 'auto'
  const hadFocus = root.contains(root.ownerDocument.activeElement)
  root.replaceChildren(iconRadios('Vault', vaultOptions(status), mode, (source, event) => {
    if (source !== mode) onPick(source, event)
  }))
  if (hadFocus) root.querySelector('[aria-checked="true"]')?.focus()  // redrawn buttons: keep keyboard focus in the group
  root.classList.toggle('split-warn', !!splitOf(status))
}
