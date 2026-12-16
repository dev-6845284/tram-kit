// Colour themes. "Follow Orca" uses the built-in palette for Orca's light or dark mode, with
// neutrals mixed from Orca's own background and text colours. A custom theme overrides any colour,
// separately for light and dark, and is kept in the plugin's storage. An imported theme package
// (theme-packages.js) is picked the same way; its colours, art and extras come from the package.
import { mix } from './style.js'
import { builtinTheme } from './palettes.js'
import { loadPackages, PKG } from './theme-packages.js'
import { BigSaver } from './saver.js'

export const ORCA_THEME = 'orca'
const STORE_KEY = 'themes'

/** Built-in stage and kind colours per mode; each keeps 3:1 contrast on Orca's background. */
export const DEFAULTS = {
  dark: {
    new: '#c4b5fd', defined: '#f59e0b', progress: '#38bdf8', blocked: '#f87171', done: '#34d399',
    memory: '#22d3ee', summary: '#93c5fd', agent: '#f472b6'
  },
  light: {
    new: '#7c3aed', defined: '#b45309', progress: '#0369a1', blocked: '#b91c1c', done: '#047857',
    memory: '#0e7490', summary: '#1d4ed8', agent: '#be185d'
  }
}

/**
 * Every colour the panel draws with, for `mode` ('dark' | 'light'), Orca's text `fg` and
 * background `bg` ('#rrggbb'), and a custom theme's overrides for that mode (or none).
 */
export function resolveTheme(mode, fg, bg, overrides = {}) {
  const m = mode === 'light' ? 'light' : 'dark'
  const o = overrides ?? {}
  const background = o.background || bg
  const text = o.text || fg
  const base = { ...DEFAULTS[m] }
  for (const key of Object.keys(base)) if (o[key]) base[key] = o[key]
  return {
    mode: m, background, text, ...base,
    canceled: o.canceled || mix(text, background, 0.44),
    archived: o.archived || mix(text, background, 0.38),
    structure: o.structure || mix(text, background, 0.62),
    link: o.link || mix(text, background, 0.22),
    linkTree: mix(o.link || mix(text, background, 0.22), text, 0.75),
    dim: mix(text, background, 0.12),
    glyph: m === 'light' ? '#ffffff' : background
  }
}

/** Any CSS colour (oklch, hsl, …) to '#rrggbb', through a 1×1 canvas. */
function resolveColor(value, fallback) {
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  ctx.fillStyle = fallback
  ctx.fillStyle = value || fallback
  ctx.fillRect(0, 0, 1, 1)
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`
}

/** Relative luminance of '#rrggbb' (WCAG). */
function luminance(hex) {
  const lin = (i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
  return 0.2126 * lin(1) + 0.7152 * lin(3) + 0.0722 * lin(5)
}

/**
 * Orca's mode and its text and background colours from what the page shows (`page`): under forced
 * colours (Windows contrast themes) the page is drawn in the system's Canvas and CanvasText, whatever
 * Orca's variables say, so the graph (a canvas the browser does not recolour) takes them too.
 * `page`: { forced, dark, bodyBg, bodyFg, orcaFg, orcaBg } (CSS colour strings); `resolve(value,
 * fallback)` turns a CSS colour into '#rrggbb'.
 */
export function baseFrom(page, resolve) {
  if (page.forced) {
    const bg = resolve(page.bodyBg, '#000000')
    const fg = resolve(page.bodyFg, '#ffffff')
    return { mode: luminance(bg) < 0.5 ? 'dark' : 'light', fg, bg, forced: true }
  }
  const dark = Boolean(page.dark)
  return {
    mode: dark ? 'dark' : 'light',
    fg: resolve(page.orcaFg, dark ? '#e6e6e6' : '#1f1f1f'),
    bg: resolve(page.orcaBg, dark ? '#1e1e1e' : '#ffffff'),
    forced: false
  }
}

/** Orca's mode and its text and background colours (browser only; baseFrom). */
export function orcaBase() {
  const root = document.documentElement
  const css = getComputedStyle(root)
  const body = getComputedStyle(document.body)
  return baseFrom({
    forced: matchMedia('(forced-colors: active)').matches,
    dark: root.classList.contains('dark') || (!root.classList.contains('light') && matchMedia('(prefers-color-scheme: dark)').matches),
    bodyBg: body.backgroundColor, bodyFg: body.color,
    orcaFg: css.getPropertyValue('--orca-foreground').trim(), orcaBg: css.getPropertyValue('--orca-background').trim()
  }, resolveColor)
}

const slug = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'theme'

/** Custom themes and which theme is in use, persisted in the plugin's storage. */
export class ThemeStore {
  /** `onError(error)`: custom themes could not be read or saved (big values go in parts, saver.js). */
  constructor(storage, { onError } = {}) {
    this.storage = storage
    this.saver = new BigSaver(storage, onError ? { onError } : {})
    this.list = []
    this.packages = []
    this.current = ORCA_THEME
    this.saved = ORCA_THEME
  }

  async load() {
    this.packages = await loadPackages(this.storage)
    const saved = await this.saver.read(STORE_KEY)
    if (saved && typeof saved === 'object') {
      this.list = Array.isArray(saved.list) ? saved.list.filter((t) => t && t.id && t.name && !String(t.id).startsWith(PKG) && !builtinTheme(t.id)) : []
      this.saved = typeof saved.current === 'string' ? saved.current : ORCA_THEME
    }
    this.current = this.usable(this.saved) ? this.saved : ORCA_THEME
    return this
  }

  /** Reads the imported packages again (after an import or a removal); a gone or refused one falls back to the default. */
  async reloadPackages() {
    this.packages = await loadPackages(this.storage)
    // The saved pick comes back when its package is imported again.
    this.current = this.usable(this.saved) ? this.saved : ORCA_THEME
    return this
  }

  /** Whether `id` names a theme that can be drawn (a refused package cannot). */
  usable(id) {
    const theme = this.byId(id)
    return Boolean(theme && (!theme.errors || !theme.errors.length))
  }

  save() {
    this.saved = this.current
    return this.saver.save(STORE_KEY, { current: this.current, list: this.list })
  }

  byId(id) {
    if (id === ORCA_THEME) return { id: ORCA_THEME, name: 'Follow Orca', dark: {}, light: {} }
    const builtin = builtinTheme(id)
    if (builtin) return builtin
    return String(id).startsWith(PKG) ? this.packages.find((p) => p.id === id) : this.list.find((t) => t.id === id)
  }

  /** The active theme's checked package (theme-format.js), or null for Follow Orca and custom themes. */
  activePackage() {
    return this.active().theme ?? null
  }

  active() {
    return this.byId(this.current) ?? this.byId(ORCA_THEME)
  }

  select(id) {
    this.current = this.usable(id) ? id : ORCA_THEME
    return this.save()
  }

  /** A new custom theme, copied from `from` (a theme id), selected. */
  create(name, from = this.current) {
    const source = this.byId(from) ?? this.byId(ORCA_THEME)
    let id = slug(name)
    for (let n = 2; this.byId(id); n++) id = `${slug(name)}-${n}`
    const theme = { id, name: name.trim() || 'My theme', dark: { ...source.dark }, light: { ...source.light } }
    this.list.push(theme)
    this.current = id
    void this.save()
    return theme
  }

  /** Replaces a custom theme's name and colours. */
  update(id, { name, dark, light }) {
    const theme = this.list.find((t) => t.id === id)
    if (!theme) return null
    if (name !== undefined) theme.name = name.trim() || theme.name
    if (dark) theme.dark = { ...dark }
    if (light) theme.light = { ...light }
    void this.save()
    return theme
  }

  /** Removes a custom theme (packages are removed by the worker: tram.themeRemove; built-ins stay). */
  remove(id) {
    if (builtinTheme(id)) return Promise.resolve()
    this.list = this.list.filter((t) => t.id !== id)
    if (this.current === id) this.current = ORCA_THEME
    return this.save()
  }
}
