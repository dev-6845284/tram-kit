// The theme drawer: pick a theme (radio list), create one from the current, edit its colours for
// light and dark (live preview, contrast shown against the background), or remove it.
import { COLOR_KEYS, contrast } from './style.js'
import { isPackage, packagesSection } from './theme-drawer-packages.js'
import { BUILTIN_THEMES, builtinTheme } from './palettes.js'
import { ORCA_THEME, resolveTheme } from './themes.js'
import { el, iconButton, iconRadios } from './ui.js'

/** Colours that are drawn on the background and so need 3:1 contrast with it. */
const ON_BACKGROUND = new Set(['new', 'defined', 'progress', 'blocked', 'done', 'canceled', 'archived', 'memory', 'summary', 'structure', 'agent', 'text'])

/** The editor's working copy; null when not editing. */
let draft = null

export function editingDraft() {
  return draft
}

function themeList(store, actions) {
  const rows = [store.byId(ORCA_THEME), ...BUILTIN_THEMES, ...store.list].map((t) => {
    const input = el('input', { type: 'radio', name: 'tram-theme', value: t.id })
    input.checked = t.id === store.current
    input.addEventListener('change', () => { draft = null; void store.select(t.id).then(actions.changed) })
    return el('label', { class: 'theme-row', title: t.note ?? null }, [input, el('span', { text: t.name })])
  })
  const builtin = builtinTheme(store.current)
  const custom = store.current !== ORCA_THEME && !isPackage(store.current) && !builtin
  const why = isPackage(store.current) ? 'An imported theme' : builtin ? 'A built-in theme' : 'Follow Orca'
  return el('div', {}, [
    el('div', { class: 'row' }, [
      el('h3', { class: 'grow', text: 'Theme' }),
      iconButton('plus', 'New theme from the current one', () => {
        const theme = store.create(`Theme ${store.list.length + 1}`)
        draft = { id: theme.id, name: theme.name, dark: { ...theme.dark }, light: { ...theme.light }, mode: actions.mode() }
        actions.changed()
      }),
      iconButton('pencil', custom ? 'Edit this theme' : `${why} cannot be edited: make a new theme (it copies the colours)`, () => {
        const t = store.active()
        draft = { id: t.id, name: t.name, dark: { ...t.dark }, light: { ...t.light }, mode: actions.mode() }
        actions.changed()
      }, { disabled: custom ? null : '' }),
      iconButton('trash-2', custom ? 'Remove this theme' : `${why} is not removed here`, () => {
        draft = null
        void store.remove(store.current).then(actions.changed)
      }, { disabled: custom ? null : '' })
    ]),
    el('div', { class: 'theme-list', role: 'radiogroup', 'aria-label': 'Theme' }, rows),
    packagesSection(store, actions)
  ])
}

function colorRow(key, label, resolved, actions) {
  const value = resolved[key]
  const input = el('input', { type: 'color', value, 'aria-label': label })
  input.addEventListener('input', () => {
    draft[draft.mode][key] = input.value
    actions.preview()
  })
  const ratio = key === 'background' ? null : contrast(value, resolved.background)
  const weak = ON_BACKGROUND.has(key) && ratio !== null && ratio < 3
  return el('div', { class: 'color-row' }, [
    input,
    el('span', { class: 'grow', text: label }),
    ratio === null ? el('span') : el('span', { class: weak ? 'ratio weak' : 'ratio', title: 'Contrast with the background (3 or more reads well)', text: `${weak ? '⚠ ' : ''}${ratio.toFixed(1)}` }),
    iconButton('rotate-ccw', `Reset ${label}`, () => {
      delete draft[draft.mode][key]
      actions.preview()
    }, { disabled: draft[draft.mode][key] ? null : '' })
  ])
}

function editor(store, base, actions) {
  const name = el('input', { type: 'text', value: draft.name, 'aria-label': 'Theme name', class: 'grow' })
  name.addEventListener('input', () => { draft.name = name.value })
  const resolved = resolveTheme(draft.mode, base.fg, base.bg, draft[draft.mode])
  const modes = iconRadios('Colours for', [
    { id: 'dark', icon: 'moon', label: 'Edit the dark-mode colours' },
    { id: 'light', icon: 'sun', label: 'Edit the light-mode colours' }
  ], draft.mode, (mode) => { draft.mode = mode; actions.preview() })
  return el('div', { class: 'editor' }, [
    el('div', { class: 'row' }, [name, modes]),
    el('p', { class: 'meta', text: draft.mode === base.mode ? 'Shown live in the graph.' : `Orca is in ${base.mode} mode: switch Orca to preview these colours.` }),
    el('div', { class: 'colors' }, COLOR_KEYS.map(([key, label]) => colorRow(key, label, resolved, actions))),
    el('div', { class: 'row end' }, [
      iconButton('x', 'Cancel changes', () => { draft = null; actions.changed() }),
      iconButton('save', 'Save the theme', () => {
        store.update(draft.id, draft)
        draft = null
        actions.changed()
      })
    ])
  ])
}

/**
 * Draws the theme drawer. `base`: { mode, fg, bg } from Orca. `actions`: changed() after a pick,
 * save or removal; preview() while editing; mode() gives Orca's current mode; addPackage(file),
 * busy(), removePackage(id), importStatus(), snow() and setSnow(on) for imported packages.
 */
export function renderThemes(root, store, base, actions) {
  if (draft && !store.byId(draft.id)) draft = null
  const note = builtinTheme(store.current)?.note
  root.replaceChildren(themeList(store, actions), draft ? editor(store, base, actions) : el('p', {
    class: 'meta', text: `${note ? `${note} ` : ''}Follow Orca uses colours made for Orca’s light and dark modes. A new theme starts as a copy you can change.`
  }))
}
