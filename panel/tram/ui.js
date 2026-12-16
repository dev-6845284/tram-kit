// Shared DOM helpers of the TRAM panel: elements, icon buttons, the reach toggle, legend, search
// results and the setup message. Text goes in through textContent, never raw HTML.
import { UI_ICONS } from '../vendor/icons.js'
import { TYPES } from './style.js'
import { keepFocus } from './keep-focus.js'
import { demoCard, isEmptyVault, needsOverlay } from './demo.js'
import { changedSettings, setupPrefill } from './setup-fields.js'

export const VAULT_MODES = [
  { id: 'auto', icon: 'locate', label: 'Vault: follow the workspace (the SSH host for workspaces on another machine, the mode tm-route sets for this computer)' },
  { id: 'local', icon: 'monitor', label: 'Vault: this computer' },
  { id: 'remote', icon: 'server', label: 'Vault: the SSH host (experimental)' }
]
export const TOP_MODES = [
  { id: 'both', icon: 'columns-2', label: 'Tree and note' },
  { id: 'tree', icon: 'list-tree', label: 'Tree only' },
  { id: 'note', icon: 'file-text', label: 'Note only' }
]

export function el(tag, props = {}, children = []) {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined) continue
    if (key === 'class') node.className = value
    else if (key === 'text') node.textContent = value
    // Through the CSSOM: a panel's content policy may refuse inline style attributes.
    else if (key === 'style') node.style.cssText = value
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value)
    else node.setAttribute(key, value)
  }
  for (const child of children) if (child) node.append(child)
  return node
}

/** An inline Lucide SVG (from our own bundle; never user text). */
export function icon(name) {
  const span = el('span', { class: 'ic', 'aria-hidden': 'true' })
  span.innerHTML = UI_ICONS[name] ?? ''
  return span
}

/**
 * A theme's drawing as an <img> (never inline markup). `chip`: { color, shape } puts glyph-mode
 * art on a small shape in the node's colour, as in the graph; full art stands alone.
 */
export function artImage(url, chip = null) {
  const img = el('img', { class: 'art', src: url, alt: '', 'aria-hidden': 'true', draggable: 'false' })
  if (!chip) return el('span', { class: 'ic art-full', 'aria-hidden': 'true' }, [img])
  return el('span', { class: `ic art-chip ${chip.shape}`, 'aria-hidden': 'true', style: `background:${chip.color}` }, [img])
}

/** A node's icon: the theme's art for it when there is some (`art`: art.js ThemeArt), else the built-in `name`. */
export function nodeIcon(node, name, art, color) {
  const url = art?.imageUrl(node)
  if (!url) return icon(name)
  return artImage(url, art.full ? null : { color, shape: KINDS[node.kind]?.shape ?? 'circle' })
}

export function iconButton(name, title, onClick, props = {}) {
  const button = el('button', { class: 'icon', type: 'button', title, 'aria-label': title, ...props, onclick: onClick })
  setIcon(button, name)
  return button
}

/** Fills every `button[data-icon]` with its icon. */
export function paintIcons(root = document) {
  for (const button of root.querySelectorAll('button[data-icon]')) setIcon(button, button.dataset.icon)
}

export function setIcon(button, name) {
  button.dataset.icon = name
  button.innerHTML = UI_ICONS[name] ?? ''
}

export function swatch(color) {
  return el('span', { class: 'swatch', style: `background:${color}` })
}

const REACH = [
  { id: 'both', icon: 'layers', label: 'tree and graph' },
  { id: 'graph', icon: 'waypoints', label: 'graph only' },
  { id: 'tree', icon: 'list-tree', label: 'tree only' }
]

/** A three-state toggle (both → graph → tree): where a filter applies. */
export function reachButton(value, what, onChange) {
  const now = REACH.find((r) => r.id === value) ?? REACH[0]
  const next = REACH[(REACH.indexOf(now) + 1) % REACH.length]
  return iconButton(now.icon, `${what} applies to the ${now.label}. Click for ${next.label}.`, () => onChange(next.id),
    { class: 'icon reach', 'data-reach': now.id })
}

/** A group of icon radio buttons; `options`: [{ id, icon, label }]. */
export function iconRadios(name, options, value, onChange) {
  return el('div', { class: 'radios', role: 'radiogroup', 'aria-label': name }, options.map((o) =>
    iconButton(o.icon, o.label, (event) => onChange(o.id, event), { role: 'radio', 'aria-checked': String(o.id === value) })))
}

/** The `?` help drawer: keyboard and pointer controls only; the graph legend explains the marks. */
export function renderLegend(root) {
  const row = (key, label) => el('div', { class: 'legend-row' }, [el('kbd', { text: key }), el('span', { text: label })])
  const keys = [['/', 'Search'], ['f', 'Fit the graph to what is shown'], ['Esc', 'Close the legend or note, or clear the selection'], ['?', 'This help'],
    ['↑ ↓ Enter', 'To-do list: move between tasks, open one'], ['c', 'To-do list: copy the task\'s codename']]
  const pointer = [['Click', 'a node to open it; empty space to clear'], ['Hover', 'a node to highlight its neighbours'],
    ['Drag', 'to pan the graph'], ['Scroll or pinch', 'to zoom']]
  root.replaceChildren(
    el('h3', { text: 'Keys' }), ...keys.map(([k, l]) => row(k, l)),
    el('h3', { text: 'Mouse and touch' }), ...pointer.map(([k, l]) => row(k, l)),
    el('p', { class: 'meta', text: 'What the nodes, colours and lines mean: the legend button in the graph bar.' })
  )
}

export function renderResults(root, rows, active, onPick) {
  root.hidden = rows.length === 0
  root.replaceChildren(...rows.map((row, i) => {
    const type = TYPES.find((t) => t.id === row.type)
    const item = el('li', { role: 'option', 'aria-selected': String(i === active) }, [
      icon(type?.glyph ?? 'file-text'),
      el('span', { class: 'title', text: row.title || row.key }),
      el('span', { class: 'kind', text: type?.label ?? row.kind })
    ])
    item.addEventListener('mousedown', (event) => {
      event.preventDefault()
      onPick(row.key)
    })
    return item
  }))
}

function setupForm(status, onSave) {
  const field = (placeholder, label) => el('input', { type: 'text', placeholder, 'aria-label': label })
  const inputs = {
    tmPath: field('/path/to/tm (empty: PATH, ~/.local/bin, ~/.taskmem/venv)', 'TaskMem command on this computer'),
    vault: field('/path/to/vault', 'Vault folder on this computer'),
    sshHost: field('user@host', 'SSH host'),
    remoteTmPath: field('/path/to/tm on the SSH host', 'TaskMem command on the SSH host'),
    remoteVault: field('/path/to/vault on the SSH host', 'Vault folder on the SSH host')
  }
  const prefill = setupPrefill(status)
  for (const [key, input] of Object.entries(inputs)) input.value = prefill[key]
  const save = () => onSave(changedSettings(prefill, Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value]))))
  for (const input of Object.values(inputs)) input.addEventListener('keydown', (e) => e.key === 'Enter' && save())
  const row = (label, input) => el('label', {}, [el('span', { text: label }), input])
  return el('div', { class: 'setup' }, [
    el('h3', { text: 'This computer' }), row('TaskMem command (tm)', inputs.tmPath), row('Vault folder', inputs.vault),
    el('h3', { text: 'Another machine over SSH (experimental)' }),
    el('p', { class: 'meta', text: 'Experimental: reading a vault over SSH may need extra troubleshooting (SSH keys, known_hosts, PATH on the host). See docs/ssh-vault.md in TRAM Kit\'s repository.' }),
    row('SSH host', inputs.sshHost),
    row('TaskMem command there', inputs.remoteTmPath), row('Vault folder there', inputs.remoteVault),
    el('p', { class: 'meta', text: 'The SSH key must log in without a prompt, and the host must already be in known_hosts (connect once with ssh first). Empty fields use TaskMem\'s tm-route config (~/.taskmem/route.json) when there is one. The header\'s vault buttons choose between the two.' }),
    el('p', { class: 'meta', text: 'The SSH host needs a POSIX shell (sh) and a TaskMem command named tm or taskmem; a Windows SSH host is not supported.' }),
    el('div', { class: 'row' }, [iconButton('save', 'Save and read the vault', save), el('span', { class: 'meta', text: 'Settings → Plugins → TRAM Kit has the same fields.' })])
  ])
}

/** The panel cannot start on this Orca (compat.js brokenMessage). */
export function renderBroken(root, { title, lines }) {
  root.replaceChildren(el('h2', { text: title }), ...lines.map((line) => el('p', { text: line })))
  root.hidden = false
}

const EMPTY = 'TaskMem answered, but this vault has no notes yet. They appear here as soon as an agent writes its first task or fact.'

/** The overlay shown while the export is not ready or the vault is empty: progress, an error, or the setup form with the demo offer (demo.js). */
export function renderMessage(root, status, actions) {
  if (!needsOverlay(status)) {
    root.hidden = true
    return
  }
  const empty = isEmptyVault(status)
  const title = empty ? 'Your TaskMem vault is empty' : { loading: 'Reading TaskMem…', unconfigured: 'TaskMem not found', error: 'The export failed' }[status.phase]
  const text = empty ? EMPTY : status.message
  const parts = [el('h2', { text: title }), text ? el('p', { text }) : null]
  if (status.phase === 'unconfigured' || empty) parts.push(demoCard(actions.demo, !empty))
  if (status.phase === 'unconfigured') parts.push(setupForm(status, actions.configure))
  if (status.phase === 'error') parts.push(iconButton('refresh-cw', 'Try again', actions.retry))
  // Status events redraw this; a path being typed into the setup form keeps its focus and text.
  keepFocus(root, () => root.replaceChildren(...parts.filter(Boolean)))
  root.hidden = false
}
