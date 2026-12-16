// Demo mode in the panel: the "What is TaskMem?" card with the demo offer (shown when TaskMem is not
// found or the vault is empty) and the header's "Demo data" badge with Leave demo. The worker owns
// the demo graph (src/worker/demo.ts); the panel only asks for it with `tram.demo`.
import { copyText } from './copy.js'
import { el, iconButton } from './ui.js'

export const TASKMEM_URL = 'https://github.com/dev-6845284/taskmem#install'

/** A vault that answered but holds no notes yet (the demo is offered there too). */
export function isEmptyVault(status) {
  return status?.phase === 'ready' && !status.demo && status.stats?.nodes === 0
}

/** Whether the panel shows the setup overlay for `status`: not ready, or a real vault with no notes. */
export function needsOverlay(status) {
  return Boolean(status) && (status.phase !== 'ready' || isEmptyVault(status))
}

const ABOUT = 'TaskMem keeps your AI agents\' tasks and memory as plain Markdown notes in one folder, the vault. ' +
  'Agents attach to the task they work on, write their progress and a summary when done, and save what they learn as facts ' +
  'that the next session can recall. TRAM Kit shows that vault: the project tree, each note, and a live graph of tasks, memory ' +
  'and the agents working now.'
const FILL = 'To fill it: connect your AI agent to TaskMem (the README\'s "Connect" step) and give it a task; the notes it writes show up here.'
const POINT = 'To use your own: install TaskMem (its README has the steps), connect your agent, then enter the tm command and ' +
  'the vault folder below, or leave them empty when tm is on PATH and the vault is in ~/TaskMem Vault.'

/**
 * The "What is TaskMem?" card: one paragraph, the README link (copyable), how to point TRAM at it (`setup`: the
 * setup form follows; else the vault is empty, so how to fill it), and Try the demo.
 */
export function demoCard(onDemo, setup = true) {
  const said = el('span', { class: 'meta', role: 'status' })
  const copy = iconButton('copy', 'Copy the TaskMem README link', async () => {
    said.textContent = (await copyText(TASKMEM_URL)) ? 'Link copied' : 'Copy failed: select the link and copy it'
  })
  return el('section', { class: 'demo-card', 'aria-label': 'What is TaskMem?' }, [
    el('h3', { text: 'What is TaskMem?' }),
    el('p', { text: ABOUT }),
    el('div', { class: 'row' }, [el('code', { class: 'demo-link', text: TASKMEM_URL }), copy, said]),
    el('p', { text: setup ? POINT : FILL }),
    el('div', { class: 'row' }, [
      el('button', { type: 'button', class: 'demo-try', onclick: () => onDemo(true) }, [el('span', { text: 'Try the demo' })]),
      el('span', { class: 'meta', text: 'Synthetic sample data, clearly marked; your settings stay as they are.' })
    ])
  ])
}

/** The header badge while the demo is on: "Demo data" and Leave demo (back to the setup form). */
export function renderDemoBadge(root, status, onDemo) {
  root.hidden = !status?.demo
  if (!status?.demo) return root.replaceChildren()
  if (root.childElementCount) return
  root.replaceChildren(
    el('span', { class: 'demo-badge', title: 'The panel shows synthetic demo data, not a TaskMem vault', text: 'Demo data' }),
    el('button', { type: 'button', class: 'demo-leave', title: 'Leave the demo and set up TaskMem', onclick: () => onDemo(false) },
      [el('span', { text: 'Leave demo' })])
  )
}
