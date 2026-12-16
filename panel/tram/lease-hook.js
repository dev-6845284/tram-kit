// "Long-tool lease: on / off / unknown" in the note of an agent (session or sub) and of a held task: whether
// TaskMem's PreToolUse hook keeps a task's lease while long tools run. The worker derives it from the export
// only (src/worker/tool-lease.ts); TRAM never reads or writes Claude Code settings. When it is not on, a
// button copies the command that installs the hook, for the user to run in a terminal.
import { copyText } from './copy.js'
import { el, icon, iconButton } from './ui.js'

export const INSTALL_COMMAND = 'tm hooks install --tool-lease'
const STATES = new Set(['on', 'off', 'unknown'])
const AGENTS = new Set(['session', 'sub'])

const TITLES = {
  on: 'TaskMem renews the task lease while a tool runs (PreToolUse hook installed)',
  off: 'The TaskMem PreToolUse hook is not in Claude Code settings: a tool running over 30 minutes can lose the task lease',
  unknown: 'TaskMem did not say whether its PreToolUse hook is installed (older TaskMem, or settings unreadable)'
}

/** { state, text, title, command } for an agent note or a held task, or null (other notes, no status yet, demo-free). */
export function leaseHookInfo(node, state) {
  if (!node || !STATES.has(state)) return null
  const agent = AGENTS.has(node.kind) && Boolean(node.lease_until || node.state === 'live')
  if (!agent && !(node.kind === 'task' && node.holder)) return null
  return { state, text: `Long-tool lease: ${state}`, title: TITLES[state], command: state === 'on' ? null : INSTALL_COMMAND }
}

/** The line, with a copy button for the install command when the hook is off or unknown; null when not shown. */
export function leaseHookLine(node, state, tell = () => {}) {
  const info = leaseHookInfo(node, state)
  if (!info) return null
  const copy = async () => tell(await copyText(info.command) ? `Copied: ${info.command}` : 'Could not copy the command')
  return el('div', { class: `meta lease-hook ${info.state}`, title: info.title }, [
    icon('hourglass'), el('span', { text: info.text }),
    info.command ? iconButton('copy', `Copy the install command: ${info.command}`, () => void copy()) : null
  ])
}
