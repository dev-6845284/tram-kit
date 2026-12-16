// The theme drawer's "Imported" part: theme packages added with the "Add theme…" file picker,
// each with its name and version, pickable and removable, with the last import's outcome and
// every problem the checks found. Text goes in through textContent only (ui.js el).
import { PKG } from './theme-packages.js'
import { el, iconButton, setIcon } from './ui.js'

function problems(list, label) {
  if (!list.length) return null
  return el('details', { class: 'theme-problems' }, [
    el('summary', { text: `${list.length} ${label}` }),
    el('ul', {}, list.slice(0, 40).map((text) => el('li', { text })))
  ])
}

function packageRow(store, pkg, actions) {
  const input = el('input', { type: 'radio', name: 'tram-theme', value: pkg.id })
  input.checked = pkg.id === store.current
  input.disabled = pkg.errors.length > 0
  input.addEventListener('change', () => void store.select(pkg.id).then(actions.changed))
  const title = `${pkg.name}${pkg.version ? ` ${pkg.version}` : ''}`
  return el('div', { class: 'theme-pkg' }, [
    el('div', { class: 'row' }, [
      el('label', { class: 'theme-row grow' }, [input, el('span', { text: title }), el('span', { class: 'meta', text: pkg.source ? ` · ${pkg.source}` : '' })]),
      iconButton('trash-2', `Remove ${title}`, () => actions.removePackage(pkg.pkgId))
    ]),
    pkg.errors.length ? el('p', { class: 'theme-error', text: `Refused: ${pkg.errors.join('; ')}` }) : null,
    problems(pkg.warnings, pkg.warnings.length === 1 ? 'entry dropped or ignored' : 'entries dropped or ignored')
  ])
}

function statusLine(status, busy) {
  if (busy) return el('p', { class: 'meta', role: 'status', text: `Adding ${busy}…` })
  if (!status) return el('p', { class: 'meta', text: 'Add theme… picks a TRAM theme package: a .zip with theme.json and its SVG files. Add as many as you like; the bin removes one.' })
  const when = status.at ? new Date(status.at).toLocaleString() : ''
  if (!status.ok) return el('p', { class: 'theme-error', text: `Import of ${status.source || 'the theme package'} refused (${when}): ${status.message}. The current theme stays.` })
  return el('p', { class: 'meta', text: `Imported ${status.message ? status.message.replace(/ imported$/, '') : status.id} from ${status.source} (${when}).` })
}

function snowToggle(store, actions) {
  const pkg = store.activePackage()
  if (!pkg?.marks.snow) return null
  const box = el('input', { type: 'checkbox' })
  box.checked = actions.snow()
  box.addEventListener('change', () => actions.setSnow(box.checked))
  return el('label', { class: 'theme-row' }, [box, el('span', { text: 'Snowfall over the graph (never with reduced motion)' })])
}

/** "Add theme…": a button that opens the system file picker (a hidden <input type=file>) for one .zip. */
function addButton(actions) {
  const input = el('input', { type: 'file', name: 'theme-zip', accept: '.zip,application/zip,application/x-zip-compressed', class: 'hidden-file', tabindex: '-1', 'aria-hidden': 'true' })
  input.addEventListener('change', () => {
    const file = input.files?.[0]
    input.value = ''
    if (file) actions.addPackage(file)
  })
  const button = el('button', { class: 'text-button', type: 'button', title: 'Add a theme package (.zip) from this computer', onclick: () => input.click() })
  if (actions.busy()) button.disabled = true
  const icon = el('span', { class: 'icon-slot' })
  setIcon(icon, 'plus')
  button.append(icon, el('span', { text: 'Add theme…' }))
  return [button, input]
}

/** The imported themes, the add button and the last import's outcome. */
export function packagesSection(store, actions) {
  return el('div', { class: 'theme-pkgs' }, [
    el('div', { class: 'row' }, [el('h3', { class: 'grow', text: 'Imported' }), ...addButton(actions)]),
    ...store.packages.map((pkg) => packageRow(store, pkg, actions)),
    snowToggle(store, actions),
    statusLine(actions.importStatus(), actions.busy())
  ])
}

/** Whether `id` is an imported package (not editable as a custom theme). */
export const isPackage = (id) => String(id).startsWith(PKG)
