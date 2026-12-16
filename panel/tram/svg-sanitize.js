// Strict SVG sanitiser for theme art (tram.theme/1). Pure: a small tokenizer reads the markup,
// keeps only an allowlisted drawing subset and writes it out again, so nothing the theme author
// typed reaches the page unparsed. Art is then only ever shown as an image (a texture or <img>),
// where scripts and external fetches do not run anyway: this is the second line of defence.

export const LIMITS = { svgBytes: 8 * 1024, elements: 150, depth: 16, viewBoxMin: 8, viewBoxMax: 64 }

const ELEMENTS = new Set(['svg', 'g', 'path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon', 'defs', 'linearGradient', 'radialGradient', 'stop'])
/** Elements that refuse the whole drawing (scripting, embedding, animation, styling, references). */
const DANGEROUS = /^(script|foreignobject|image|use|style|animate\w*|set|filter|iframe|object|embed|a|feimage|pattern|mask|clippath|symbol|switch|text|tspan|textpath|font|cursor|handler|listener)$/i
const PAINT = new Set(['fill', 'stroke', 'stop-color'])
const NUMBERS = new Set(['cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'width', 'height', 'x1', 'y1', 'x2', 'y2', 'fx', 'fy', 'fr', 'offset',
  'stroke-width', 'stroke-miterlimit', 'stroke-dashoffset', 'opacity', 'fill-opacity', 'stroke-opacity', 'stop-opacity'])
const KEYWORDS = {
  'fill-rule': ['nonzero', 'evenodd'], 'clip-rule': ['nonzero', 'evenodd'], 'stroke-linecap': ['butt', 'round', 'square'],
  'stroke-linejoin': ['miter', 'round', 'bevel', 'arcs', 'miter-clip'], gradientUnits: ['userSpaceOnUse', 'objectBoundingBox'],
  spreadMethod: ['pad', 'reflect', 'repeat']
}
const OTHER = new Set(['id', 'd', 'points', 'transform', 'gradientTransform', 'viewBox', 'xmlns', 'version', 'stroke-dasharray'])

const NUMBER = /^-?(\d+\.?\d*|\.\d+)(e-?\d+)?(%|px)?$/i
const PATH = /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,+\-\s]*$/
const POINTS = /^[0-9eE.,+\-\s]*$/
const TRANSFORM = /^(\s*(matrix|translate|scale|rotate|skewX|skewY)\s*\([0-9eE.,+\-\s]*\)\s*,?)*\s*$/
const DASHES = /^(none|[0-9eE.,\s]*)$/
const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i
const TOKEN = /^@([a-z][a-zA-Z]*)$/
const ID = /^[A-Za-z][\w-]{0,40}$/

/** One paint value: none, hex, a `@token` from `tokens`, a plain colour name, or url(#id). */
function paintOk(value, tokens) {
  if (value === 'none' || value === 'transparent' || HEX.test(value)) return true
  const token = TOKEN.exec(value)
  if (token) return tokens.has(token[1]) || 'refuse'
  if (/^url\(#[A-Za-z][\w-]{0,40}\)$/.test(value)) return true
  return /^[a-z]{3,20}$/i.test(value) && value.toLowerCase() !== 'currentcolor'
}

/** Whether attribute `name` may carry `value`; false drops the attribute, 'refuse' drops the drawing. */
function attrOk(name, value, tokens) {
  const lower = name.toLowerCase()
  if (lower.startsWith('on') || lower.includes('href') || lower === 'style' || lower.includes(':')) return 'refuse'
  if (/url\s*\(/i.test(value) && !(PAINT.has(name) && /^url\(#/.test(value))) return 'refuse'
  if (/javascript:|expression\s*\(|[<>\\]/i.test(value)) return 'refuse'
  if (PAINT.has(name)) return paintOk(value, tokens)
  if (NUMBERS.has(name)) return NUMBER.test(value)
  if (KEYWORDS[name]) return KEYWORDS[name].includes(value)
  if (!OTHER.has(name)) return false
  if (name === 'id') return ID.test(value)
  if (name === 'd') return PATH.test(value)
  if (name === 'points') return POINTS.test(value)
  if (name === 'transform' || name === 'gradientTransform') return TRANSFORM.test(value)
  if (name === 'stroke-dasharray') return DASHES.test(value)
  if (name === 'xmlns') return value === 'http://www.w3.org/2000/svg'
  if (name === 'version') return /^1\.[01]$/.test(value)
  return /^[-0-9.\s,]+$/.test(value) // viewBox
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const decode = (v) => v.replace(/&(amp|lt|gt|quot|apos|#\d{1,5}|#x[0-9a-f]{1,4});/gi, (m, e) => {
  if (e[0] !== '#') return ENTITIES[e.toLowerCase()]
  return String.fromCharCode(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10))
})
const escape = (v) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Splits markup into tags; text between tags must be blank. Throws on anything else. */
function tokenize(text) {
  const tokens = []
  let at = 0
  while (at < text.length) {
    const lt = text.indexOf('<', at)
    const gap = text.slice(at, lt < 0 ? text.length : lt)
    if (gap.trim()) tokens.push({ text: true })  // refused in build(), after any element before it
    if (lt < 0) break
    if (text.startsWith('<!--', lt)) {
      const end = text.indexOf('-->', lt + 4)
      if (end < 0) throw new Error('unclosed comment')
      at = end + 3
      continue
    }
    if (text.startsWith('<?xml', lt) && !tokens.length) {
      const end = text.indexOf('?>', lt)
      if (end < 0) throw new Error('unclosed declaration')
      at = end + 2
      continue
    }
    if (/^<[!?]/.test(text.slice(lt, lt + 2))) throw new Error('doctype, CDATA or processing instruction')
    const gt = findTagEnd(text, lt)
    tokens.push(parseTag(text.slice(lt + 1, gt)))
    at = gt + 1
  }
  return tokens
}

/** The index of the `>` closing the tag at `lt`, skipping quoted attribute values. */
function findTagEnd(text, lt) {
  let quote = ''
  for (let i = lt + 1; i < text.length; i++) {
    const c = text[i]
    if (quote) quote = c === quote ? '' : quote
    else if (c === '"' || c === "'") quote = c
    else if (c === '<') break
    else if (c === '>') return i
  }
  throw new Error('unclosed tag')
}

const ATTR = /\s*([A-Za-z_:][\w:.-]*)\s*=\s*("([^"]*)"|'([^']*)')/y

function parseTag(inner) {
  if (inner.startsWith('/')) {
    const name = inner.slice(1).trim()
    if (!/^[A-Za-z][\w:.-]*$/.test(name)) throw new Error('bad closing tag')
    return { close: name }
  }
  const self = inner.endsWith('/')
  const body = self ? inner.slice(0, -1) : inner
  const m = /^[A-Za-z][\w:.-]*/.exec(body)
  if (!m) throw new Error('bad tag')
  const attrs = []
  ATTR.lastIndex = m[0].length
  let at = ATTR.lastIndex
  for (let a = ATTR.exec(body); a; a = ATTR.exec(body)) {
    attrs.push([a[1], decode(a[3] ?? a[4])])
    at = ATTR.lastIndex
  }
  if (body.slice(at).trim()) throw new Error(`bad attributes in <${m[0]}>`)
  return { open: m[0], attrs, self }
}

/** The viewBox `[x, y, w, h]` of the root, or null when it is missing or out of range. */
export function parseViewBox(value) {
  const parts = String(value ?? '').trim().split(/[\s,]+/).map(Number)
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return null
  const [, , w, h] = parts
  if (w < LIMITS.viewBoxMin || h < LIMITS.viewBoxMin || w > LIMITS.viewBoxMax || h > LIMITS.viewBoxMax) return null
  return parts
}

/** Keeps the allowed attributes of one element; records dropped ones in `notes`. */
function cleanAttrs(name, attrs, tokens, notes) {
  const out = []
  for (const [key, value] of attrs) {
    const ok = attrOk(key, value.trim(), tokens)
    if (ok === 'refuse') throw new Error(`${key} on <${name}>`)
    if (ok) out.push([key, value.trim()])
    else notes.add(`${key}`)
  }
  return out
}

/**
 * Sanitises one SVG drawing. `tokens`: the `@name` colour tokens allowed in paint attributes.
 * Returns { svg, viewBox, warnings } or { error } (the drawing is refused as a whole).
 */
export function sanitizeSvg(text, tokens = new Set()) {
  if (typeof text !== 'string' || !text.trim()) return { error: 'empty' }
  if (new TextEncoder().encode(text).length > LIMITS.svgBytes) return { error: `larger than ${LIMITS.svgBytes / 1024} KiB` }
  try {
    return build(tokenize(text), tokens)
  } catch (error) {
    return { error: error.message }
  }
}

function build(tokens, allowed) {
  const out = []
  const stack = []
  const notes = new Set()
  let count = 0
  let viewBox = null
  for (const t of tokens) {
    if (t.text) throw new Error('text outside tags')
    if (t.close) {
      if (stack.pop() !== t.close) throw new Error(`mismatched </${t.close}>`)
      out.push(`</${t.close}>`)
      continue
    }
    if (DANGEROUS.test(t.open) || !ELEMENTS.has(t.open)) throw new Error(t.open)
    if (!stack.length && (t.open !== 'svg' || out.length)) throw new Error('the root must be one <svg>')
    if (++count > LIMITS.elements) throw new Error(`more than ${LIMITS.elements} elements`)
    if (stack.length >= LIMITS.depth) throw new Error('nested too deep')
    let attrs = cleanAttrs(t.open, t.attrs, allowed, notes)
    if (t.open === 'svg' && !stack.length) {
      viewBox = parseViewBox(attrs.find(([k]) => k === 'viewBox')?.[1] ?? '0 0 24 24')
      if (!viewBox) throw new Error('viewBox missing or not 8 to 64 units wide and high')
      attrs = rootAttrs(attrs, viewBox)
    }
    out.push(`<${t.open}${attrs.map(([k, v]) => ` ${k}="${escape(v)}"`).join('')}${t.self ? '/>' : '>'}`)
    if (!t.self) stack.push(t.open)
  }
  if (stack.length || !out.length) throw new Error('unclosed <svg>')
  const warnings = notes.size ? [`ignored attributes: ${[...notes].sort().join(', ')}`] : []
  return { svg: out.join(''), viewBox, warnings }
}

/** The root's attributes with xmlns, viewBox, width and height set (an image needs a size). */
function rootAttrs(attrs, [x, y, w, h]) {
  const keep = attrs.filter(([k]) => !['xmlns', 'viewBox', 'width', 'height'].includes(k))
  return [['xmlns', 'http://www.w3.org/2000/svg'], ['viewBox', `${x} ${y} ${w} ${h}`], ['width', String(w)], ['height', String(h)], ...keep]
}
