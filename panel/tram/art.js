// Theme art: which drawing a node gets, as an SVG data URL. Pure (no DOM).
// Lookup order: the theme's art for the node's kind in its state, then for the kind, then the same
// for the kind it borrows from (a subtask uses task art, a sub-agent the main agent's), then none
// (the built-in Lucide glyph, drawn by the graph's own image layer, stays). `@tokens` in the
// sanitised SVG become the current mode's hex colours, so one drawing serves every state.
import { colorKey, KINDS } from './style.js'
import { ART_KEYS, STAGE_IDS } from './theme-format.js'

/** The node type each art key stands for (its colour key depends on it). */
const ART_TYPE = {
  realm: 'realm', core: 'structure', trunk: 'structure', branch: 'structure', fact: 'fact', summary: 'summary',
  tsummary: 'summary', project: 'project', wave: 'wave', task: 'task', subtask: 'subtask', session: 'agent', sub: 'subagent'
}
/** Built-in glyphs are drawn with this padding (view.js); glyph-mode art gets the same room. */
export const GLYPH_PADDING = 0.22

/** The art key of a node: its kind, or `subtask` for a task drawn as a subtask. */
export function artKey(node) {
  if (node.kind === 'task' && node.type === 'subtask') return 'subtask'
  return KINDS[node.kind] ? node.kind : 'fact'
}

/** Kinds that use another kind's art when they have none of their own. */
export const ART_FALLBACK = { subtask: 'task', sub: 'session' }

/** Where the drawing of `key` in `stage` comes from: { from, state } (the art key and whether it is a state's own), or null. */
export function artSource(theme, key, stage) {
  for (let from = key; from; from = ART_FALLBACK[from]) {
    const entry = theme?.art?.nodes?.[from]
    if (entry?.states?.[stage]) return { from, state: true }
    if (entry?.svg) return { from, state: false }
  }
  return null
}

/** The sanitised drawing for `key` in `stage` (artSource's order); null when none. */
export function pickArt(theme, key, stage) {
  const src = artSource(theme, key, stage)
  if (!src) return null
  const entry = theme.art.nodes[src.from]
  return src.state ? entry.states[stage] : entry.svg
}

/**
 * The shape a node is drawn with: full art is drawn unclipped on a sharp square the size of the
 * node (its click area too), not cut to the kind's circle, diamond or triangle.
 */
export const FULL_ART_SHAPE = 'artbox'
export function drawnShape(shape, full, hasArt) {
  return full && hasArt ? FULL_ART_SHAPE : shape
}

/** `@name` → hex for one node: `@state` is the node's own colour, `@ink` the text, `@paper` the background. */
export function tokenColors(palette, stateColor) {
  return { ...palette, state: stateColor, ink: palette.text, paper: palette.background }
}

export function fillTokens(svg, colors) {
  return svg.replace(/"@([a-zA-Z]+)"/g, (m, name) => `"${colors[name] ?? colors.text ?? '#888888'}"`)
}

/**
 * The viewBox that places glyph-mode art where the built-in glyph sits: inside the node's shape,
 * smaller and lower in a triangle (style.js iconFor), with the image layer's padding added.
 */
export function placedViewBox([x, y, w, h], shape, mode) {
  if (mode === 'full') return [x, y, w, h]
  let box = [x, y, w, h]
  if (shape === 'triangle') box = [x - 0.375 * w, y - (13 / 24) * h, 1.75 * w, 1.75 * h]
  const [bx, by, bw, bh] = box
  return [bx - GLYPH_PADDING * bw, by - GLYPH_PADDING * bh, bw * (1 + 2 * GLYPH_PADDING), bh * (1 + 2 * GLYPH_PADDING)]
}

const round = (n) => Math.round(n * 1000) / 1000

function withViewBox(svg, box) {
  const [x, y, w, h] = box.map(round)
  return svg.replace(/^<svg([^>]*?) viewBox="[^"]*" width="[^"]*" height="[^"]*"/, `<svg$1 viewBox="${x} ${y} ${w} ${h}" width="${w}" height="${h}"`)
}

const viewBoxOf = (svg) => /^<svg[^>]* viewBox="([^"]*)"/.exec(svg)[1].split(' ').map(Number)
export const dataUrl = (svg) => `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`

/** One mode's art for a checked theme (theme-format.js) and a resolved palette (themes.js). */
export class ThemeArt {
  constructor(theme, palette) {
    this.theme = theme
    this.palette = palette
    this.mode = theme?.art?.mode ?? 'glyph'
    this.cache = new Map()
  }

  /** Whether the theme draws anything of its own. */
  get any() {
    return Boolean(this.theme && Object.keys(this.theme.art.nodes).length)
  }

  get full() {
    return this.mode === 'full' && this.any
  }

  /** The graph drawing of `node` (placed for its shape), or '' for the built-in glyph. */
  graphUrl(node) {
    return this.url(node, true)
  }

  /** The drawing of `node` for an <img> in the tree, legend or note (its own viewBox), or ''. */
  imageUrl(node) {
    return this.url(node, false)
  }

  url(node, placed) {
    if (!this.any) return ''
    const key = artKey(node)
    const svg = pickArt(this.theme, key, node.stage)
    if (!svg) return ''
    const state = this.palette[colorKey(node)] ?? this.palette.text
    const id = `${key}|${node.stage}|${state}|${placed}`
    let url = this.cache.get(id)
    if (url === undefined) {
      let out = fillTokens(svg, tokenColors(this.palette, state))
      if (placed) out = withViewBox(out, placedViewBox(viewBoxOf(out), (KINDS[node.kind] ?? KINDS.fact).shape, this.mode))
      url = dataUrl(out)
      this.cache.set(id, url)
    }
    return url
  }

  /** Every graph drawing this theme can produce in this mode (to load into the texture first). */
  allGraphUrls() {
    if (!this.any) return []
    const urls = new Set()
    for (const key of ART_KEYS) {
      const node = sampleNode(key)
      for (const stage of STAGE_IDS) {
        const url = this.graphUrl({ ...node, stage })
        if (url) urls.add(url)
      }
    }
    return [...urls]
  }
}

/** A stand-in node of an art key, for previews and preloading. */
export function sampleNode(key, stage = 'new') {
  return key === 'subtask' ? { kind: 'task', type: 'subtask', stage } : { kind: key, type: ART_TYPE[key], stage }
}
