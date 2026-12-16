// The note view beside the tree: title, state chips, links to neighbours and the Markdown body.
import { briefButton } from './brief.js'
import { claimInfo } from './claim-model.js'
import { leaseHookLine } from './lease-hook.js'
import { render } from './markdown.js'
import { colorKey, STAGES, TYPES } from './style.js'
import { el, icon, iconButton, nodeIcon, swatch } from './ui.js'

const INCOMING = {
  up: 'child', parent: 'child', projectId: 'task', parentId: 'subtask', task_cores: 'listed by', dependencies: 'needed by',
  supersedes: 'superseded by', summary: 'summarises', covers: 'covered by', task: 'agent', wave: 'summary', memory_core: 'realm'
}

const RELATION = {
  up: 'parent', parent: 'parent', projectId: 'in', parentId: 'subtask of', task_cores: 'tasks', dependencies: 'depends on',
  supersedes: 'supersedes', summary: 'summary', covers: 'covers', task: 'working on', wave: 'wave', memory_core: 'memory'
}

export function renderEmptyNote(root) {
  root.replaceChildren(el('div', { class: 'empty-note' }, [
    icon('file-text'),
    el('p', { text: 'Select a note in the tree or the graph to read it here.' })
  ]))
}

function chips(node, theme, art) {
  const type = TYPES.find((t) => t.id === node.type)
  const stage = STAGES.find((s) => s.id === node.stage)
  const plain = [node.realm, node.size, node.priority, node.progress !== undefined && node.kind === 'task' ? `${node.progress}%` : null,
    node.ai ? `${node.ai}${node.agent_type ? ` · ${node.agent_type}` : ''}` : null]
  return el('div', { class: 'chips' }, [
    el('span', { class: 'chip' }, [nodeIcon(node, type?.glyph ?? 'file-text', art, theme[colorKey(node)] ?? theme.text), el('span', { text: type?.label ?? node.kind })]),
    stage ? el('span', { class: 'chip state', title: `TaskMem state: ${node.state}` }, [swatch(theme[stage.id]), el('span', { text: stage.label })]) : null,
    ...plain.filter(Boolean).map((text) => el('span', { class: 'chip', text: String(text) })),
    // Sessions and subs (tram.graph/1.1): the machine the agent runs on.
    node.host ? el('span', { class: 'chip', title: 'The machine this agent runs on', text: `on ${node.host}` }) : null
  ])
}

/** Tasks (tram.graph/1.3): who holds the task, last activity and lease end, or a handoff reservation. */
function claimLine(node) {
  const claim = claimInfo(node)
  return claim ? el('div', { class: `meta claim ${claim.state}`, title: 'Task claim from TaskMem (read-only)' }, [
    icon(claim.state === 'reserved' ? 'hourglass' : 'bot'), el('span', { text: claim.text })]) : null
}

/** `links`: [{ key, type, incoming, title }]; `resolve(target)` maps a wikilink to a key. */
export function renderNote(root, view, links, resolve, theme, art, actions) {
  const node = view.node
  if (!node) {
    root.replaceChildren(el('p', { class: 'meta', text: view.error ?? 'Not found' }))
    return
  }
  const linkEls = links.slice(0, 40).map((l) =>
    el('a', { href: '#', 'data-key': l.key, title: l.title, text: `${(l.incoming ? INCOMING : RELATION)[l.type] ?? l.type}: ${l.title.slice(0, 40)}` }))
  const body = el('div', { class: 'body' })
  body.innerHTML = view.error ? '' : render(view.body || '_Empty note_', resolve)
  const parts = [
    el('header', {}, [
      el('h2', { text: node.title || node.key }),
      // Tasks and agents whose Orca workspace is known: its name, copyable (orca-links.js); absent otherwise.
      actions.workspace?.(node) ?? null,
      // Tasks: copies TaskMem's hand-off brief (brief.js); the outcome goes where the other copies report.
      briefButton(node, actions.tell ?? (() => {})),
      iconButton('crosshair', 'Show in the graph', actions.focus),
      iconButton('x', 'Close (Esc)', actions.close)
    ]),
    chips(node, theme, art),
    claimLine(node),
    leaseHookLine(node, actions.toolLease, actions.tell),
    el('div', { class: 'meta', text: `${node.path}${node.updated ? ` · updated ${node.updated.slice(0, 16).replace('T', ' ')}` : ''}` }),
    linkEls.length ? el('div', { class: 'links' }, linkEls) : null,
    view.error ? el('p', { class: 'meta', text: view.error }) : body,
    view.truncated ? el('p', { class: 'meta', text: 'Long note: the end is cut off.' }) : null
  ]
  root.replaceChildren(...parts.filter(Boolean))
}
