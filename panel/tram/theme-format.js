// The theme package format `tram.theme/1`: checks a parsed theme.json and returns a clean copy
// the panel can draw from, with every problem listed. Pure (no DOM), so Node tests run it.
// A theme that fails the top-level checks is refused; a broken entry inside is dropped and falls
// back to the built-in look (art.js), with a warning.
import { sanitizeSvg } from './svg-sanitize.js'
import { EDGE_KINDS, KINDS, STAGES } from './style.js'

export const FORMAT = 'tram.theme/1'
export const THEME_LIMITS = { jsonBytes: 256 * 1024, variants: 120 }
/** Art keys: the node kinds plus `subtask` (a task drawn smaller). */
export const ART_KEYS = [...Object.keys(KINDS), 'subtask']
export const STAGE_IDS = STAGES.map((s) => s.id)
/** Palette keys a theme may set (no background in v1: Orca's stays). */
export const PALETTE_KEYS = [...STAGE_IDS, 'memory', 'summary', 'structure', 'agent', 'link']
/** `@name` tokens in art and colour values: the palette, the node's own colour, Orca's text and background. */
export const TOKENS = new Set([...PALETTE_KEYS, 'state', 'ink', 'paper'])
/** A theme's version: 1.2.3, optionally -beta.1 / +x (src/worker/theme-import.ts checks the same). */
export const VERSION_RE = /^\d+\.\d+\.\d+([-+][\w.-]{1,20})?$/
const TOP_KEYS = new Set(['format', 'id', 'name', 'version', 'author', 'description', 'colors', 'art', 'edges', 'marks', 'label', 'nodeSize'])
const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i
const TOKEN = /^@([a-z][a-zA-Z]*)$/

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))

/** A colour value: '#rgb', '#rrggbb' or a known `@token`; null otherwise. */
export function colorValue(value) {
  if (typeof value !== 'string') return null
  if (HEX.test(value)) return value.toLowerCase()
  const token = TOKEN.exec(value)
  return token && TOKENS.has(token[1]) ? value : null
}

/** A number in [lo, hi], or null. */
function numberIn(value, lo, hi) {
  return typeof value === 'number' && Number.isFinite(value) && value >= lo && value <= hi ? value : null
}

function checkHead(doc, errors) {
  if (!isObject(doc)) return void errors.push('theme.json is not a JSON object')
  const major = /^tram\.theme\/(\d+)(\.\d+)?$/.exec(String(doc.format ?? ''))
  if (!major) errors.push(`format must be "${FORMAT}"`)
  else if (major[1] !== '1') errors.push(`format ${doc.format} is newer than this TRAM Kit understands`)
  if (typeof doc.id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,39}$/.test(doc.id)) errors.push('id: 1 to 40 of a-z, 0-9 and -, starting with a letter or digit')
  if (typeof doc.name !== 'string' || !doc.name.trim() || doc.name.length > 60) errors.push('name: 1 to 60 characters')
  if (typeof doc.version !== 'string' || !VERSION_RE.test(doc.version)) errors.push('version: like 1.0.0')
}

function checkColors(colors, warnings) {
  const out = { dark: {}, light: {} }
  if (colors === undefined) return out
  if (!isObject(colors)) return warnings.push('colors: not an object'), out
  for (const [mode, map] of Object.entries(colors)) {
    if (!out[mode] || !isObject(map)) { warnings.push(`colors.${mode}: ignored`); continue }
    for (const [key, value] of Object.entries(map)) {
      if (key === 'background' || key === 'text') warnings.push(`colors.${mode}.${key}: a theme keeps Orca's ${key} in v1`)
      else if (!PALETTE_KEYS.includes(key)) warnings.push(`colors.${mode}.${key}: unknown colour`)
      else if (!HEX.test(String(value))) warnings.push(`colors.${mode}.${key}: not a hex colour`)
      else out[mode][key] = String(value).toLowerCase()
    }
  }
  return out
}

/** One drawing; null (with a warning) when the sanitiser refuses it. */
function checkSvg(where, svg, warnings, budget) {
  if (budget.left <= 0) return warnings.push(`${where} dropped (more than ${THEME_LIMITS.variants} drawings)`), null
  const result = sanitizeSvg(svg, TOKENS)
  if (result.error) return warnings.push(`${where} dropped (${result.error})`), null
  for (const w of result.warnings) warnings.push(`${where}: ${w}`)
  budget.left--
  return result.svg
}

function checkArtEntry(key, entry, warnings, budget) {
  if (!isObject(entry)) return warnings.push(`art.nodes.${key}: not an object`), null
  const out = { svg: entry.svg === undefined ? null : checkSvg(`art.nodes.${key}`, entry.svg, warnings, budget), states: {} }
  if (entry.states !== undefined && !isObject(entry.states)) warnings.push(`art.nodes.${key}.states: not an object`)
  for (const [stage, variant] of Object.entries(isObject(entry.states) ? entry.states : {})) {
    if (!STAGE_IDS.includes(stage)) { warnings.push(`art.nodes.${key}.states.${stage}: unknown state`); continue }
    const svg = isObject(variant) ? checkSvg(`art.nodes.${key}.states.${stage}`, variant.svg, warnings, budget) : null
    if (svg) out.states[stage] = svg
    else if (!isObject(variant)) warnings.push(`art.nodes.${key}.states.${stage}: not an object`)
  }
  return out.svg || Object.keys(out.states).length ? out : null
}

function checkArt(art, warnings) {
  const out = { mode: 'glyph', nodes: {} }
  if (art === undefined) return out
  if (!isObject(art)) return warnings.push('art: not an object'), out
  if (art.mode === 'full' || art.mode === 'glyph') out.mode = art.mode
  else if (art.mode !== undefined) warnings.push('art.mode: "glyph" or "full"')
  const budget = { left: THEME_LIMITS.variants }
  for (const [key, entry] of Object.entries(isObject(art.nodes) ? art.nodes : {})) {
    if (!ART_KEYS.includes(key)) { warnings.push(`art.nodes.${key}: unknown node kind`); continue }
    const clean = checkArtEntry(key, entry, warnings, budget)
    if (clean) out.nodes[key] = clean
  }
  return out
}

function checkEdges(edges, warnings) {
  const out = {}
  if (edges === undefined) return out
  const kinds = EDGE_KINDS.map((k) => k.id)
  for (const [kind, look] of Object.entries(isObject(edges) ? edges : {})) {
    if (!kinds.includes(kind) || !isObject(look)) { warnings.push(`edges.${kind}: ignored`); continue }
    const clean = {}
    if (look.color !== undefined) clean.color = colorValue(look.color) ?? (warnings.push(`edges.${kind}.color: not a colour`), undefined)
    if (look.gapColor !== undefined) clean.gapColor = colorValue(look.gapColor) ?? (warnings.push(`edges.${kind}.gapColor: not a colour`), undefined)
    for (const [key, lo, hi] of [['width', 0.3, 4], ['dash', 0, 20], ['gap', 0, 20]]) {
      if (look[key] === undefined) continue
      const n = numberIn(look[key], lo, hi)
      if (n === null) warnings.push(`edges.${kind}.${key}: a number from ${lo} to ${hi}`)
      else clean[key] = n
    }
    out[kind] = JSON.parse(JSON.stringify(clean))
  }
  return out
}

function checkMarks(marks, warnings) {
  const out = { working: { style: 'ring', color: null }, snow: null }
  if (marks === undefined) return out
  if (!isObject(marks)) return warnings.push('marks: not an object'), out
  const w = marks.working
  if (isObject(w)) {
    if (w.style === 'ring' || w.style === 'sparkle') out.working.style = w.style
    else if (w.style !== undefined) warnings.push('marks.working.style: "ring" or "sparkle"')
    if (w.color !== undefined) out.working.color = colorValue(w.color) ?? (warnings.push('marks.working.color: not a colour'), null)
  }
  if (isObject(marks.snow)) {
    out.snow = { color: colorValue(marks.snow.color) ?? '#ffffff', density: clamp(numberIn(marks.snow.density, 0, 1) ?? 0.5, 0.1, 1) }
  }
  for (const key of Object.keys(marks)) if (key !== 'working' && key !== 'snow') warnings.push(`marks.${key}: unknown mark`)
  return out
}

/**
 * Checks a parsed theme.json. Returns { theme, errors, warnings }: `theme` is null when `errors`
 * is not empty (the theme is refused); otherwise it holds only checked, sanitised values.
 */
export function validateTheme(doc) {
  const errors = []
  const warnings = []
  checkHead(doc, errors)
  if (!errors.length && JSON.stringify(doc).length > THEME_LIMITS.jsonBytes) errors.push(`theme.json larger than ${THEME_LIMITS.jsonBytes / 1024} KiB`)
  if (errors.length) return { theme: null, errors, warnings }
  for (const key of Object.keys(doc)) if (!TOP_KEYS.has(key)) warnings.push(`${key}: unknown key, ignored`)
  const label = isObject(doc.label) ? colorValue(doc.label.color) : null
  if (doc.label !== undefined && !label) warnings.push('label.color: not a colour')
  const nodeSize = doc.nodeSize === undefined ? 1 : numberIn(doc.nodeSize, 0.5, 2)
  if (nodeSize === null) warnings.push('nodeSize: a number from 0.5 to 2')
  const theme = {
    format: FORMAT, id: doc.id, name: doc.name.trim(), version: doc.version,
    author: typeof doc.author === 'string' ? doc.author.slice(0, 80) : '',
    colors: checkColors(doc.colors, warnings), art: checkArt(doc.art, warnings), edges: checkEdges(doc.edges, warnings),
    marks: checkMarks(doc.marks, warnings), label: label ?? null, nodeSize: nodeSize ?? 1
  }
  return { theme, errors, warnings }
}
