// Theme packages on the panel side: the SVG sanitiser, the tram.theme/1 checks and fallbacks,
// art lookup and colour tokens. The tiny theme in fixtures/themes/tiny is synthetic.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assert, test } from 'orca/testing'
// @ts-expect-error plain JS module without type declarations
import { LIMITS, sanitizeSvg } from '../panel/tram/svg-sanitize.js'
// @ts-expect-error plain JS module without type declarations
import { THEME_LIMITS, TOKENS, validateTheme, VERSION_RE } from '../panel/tram/theme-format.js'
// @ts-expect-error plain JS module without type declarations
import { artKey, artSource, drawnShape, FULL_ART_SHAPE, placedViewBox, sampleNode, ThemeArt } from '../panel/tram/art.js'
// @ts-expect-error plain JS module without type declarations
import { resolveTheme, ThemeStore } from '../panel/tram/themes.js'
// @ts-expect-error plain JS module without type declarations
import { IMPORTED_KEY, packageLogLine, resolvePackage } from '../panel/tram/theme-packages.js'
// @ts-expect-error plain JS module without type declarations
import { edgeLook } from '../panel/tram/style.js'
import { VERSION_RE as WORKER_VERSION_RE } from '../src/worker/theme-import'

const here = dirname(fileURLToPath(import.meta.url))
const tinyDir = join(here, 'fixtures/themes/tiny')
/** The tiny theme as the worker stores it: file references replaced with the SVG text. */
function tiny(): Record<string, any> {
  const doc = JSON.parse(readFileSync(join(tinyDir, 'theme.json'), 'utf8'))
  const read = (entry: Record<string, unknown>) => {
    if (entry.file) entry.svg = readFileSync(join(tinyDir, entry.file as string), 'utf8')
    delete entry.file
  }
  for (const entry of Object.values(doc.art.nodes) as Record<string, any>[]) {
    read(entry)
    for (const v of Object.values(entry.states ?? {}) as Record<string, unknown>[]) read(v)
  }
  return doc
}
const SVG = (inner: string, attrs = 'viewBox="0 0 24 24"') => `<svg xmlns="http://www.w3.org/2000/svg" ${attrs}>${inner}</svg>`
const DARK = resolveTheme('dark', '#e6e6e6', '#1e1e1e')

test('sanitiser keeps the drawing subset and writes it out again', () => {
  const r = sanitizeSvg(`<?xml version="1.0"?><!-- c -->${SVG('<g transform="translate(1 2)"><path d="M1 1L5 5z" fill="@state" stroke="#fff" stroke-width="2"/><circle cx="3" cy="3" r="1" fill="url(#g)"/></g><defs><linearGradient id="g"><stop offset="0" stop-color="red"/></linearGradient></defs>')}`, TOKENS)
  assert.equal(r.error, undefined)
  assert.match(r.svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" viewBox="0 0 24 24" width="24" height="24">/)
  assert.match(r.svg, /<path d="M1 1L5 5z" fill="@state" stroke="#fff" stroke-width="2"\/>/)
  assert.deepEqual(r.viewBox, [0, 0, 24, 24])
})

test('sanitiser refuses script, foreignObject, href, on-handlers, style and url refs', () => {
  const bad = [
    SVG('<script>alert(1)</script>'), SVG('<foreignObject><div/></foreignObject>'), SVG('<image href="x.png"/>'),
    SVG('<use href="#a"/>'), SVG('<path d="M0 0" onclick="alert(1)"/>'), SVG('<path d="M0 0" xlink:href="javascript:x"/>'),
    SVG('<path d="M0 0" style="fill:red"/>'), SVG('<style>path{}</style>'), SVG('<path d="M0 0" fill="url(http://x/y)"/>'),
    SVG('<rect width="1" height="1" filter="url(#f)"/>'), SVG('<animate attributeName="x"/>'), SVG('<text>hi</text>'),
    `<!DOCTYPE svg [<!ENTITY x "y">]>${SVG('')}`, SVG('<![CDATA[x]]>'), SVG('loose text'), SVG('<path d="M0 0" fill="&lt;x"/>'),
    '<g/>', `${SVG('')}${SVG('')}`, SVG('<path d="M0 0">'), SVG('', 'viewBox="0 0 2 2"'), SVG('', 'viewBox="0 0 500 500"'),
    SVG('<path d="M0 0" fill="@nope"/>')
  ]
  for (const svg of bad) assert.ok(sanitizeSvg(svg, TOKENS).error, svg)
  assert.equal(sanitizeSvg(SVG('<script>alert(1)</script>'), TOKENS).error, 'script') // the element is named, not its text
})

test('sanitiser: unknown harmless attributes are dropped with a warning; limits hold', () => {
  const r = sanitizeSvg(SVG('<path d="M0 0" class="x" data-name="y" fill="#000"/>'), TOKENS)
  assert.equal(r.svg.includes('class'), false)
  assert.deepEqual(r.warnings, ['ignored attributes: class, data-name'])
  assert.match(sanitizeSvg(SVG('<path d="M0 0"/>'.repeat(LIMITS.elements)), TOKENS).error, /elements/)
  assert.match(sanitizeSvg(SVG(`<path d="${'M0 0'.repeat(3000)}"/>`), TOKENS).error, /KiB/)
  assert.match(sanitizeSvg(SVG('<g>'.repeat(20) + '</g>'.repeat(20)), TOKENS).error, /deep/)
})

test('format: the tiny theme loads with no dropped entries', () => {
  const { theme, errors, warnings } = validateTheme(tiny())
  assert.deepEqual(errors, [])
  assert.deepEqual(warnings, [])
  assert.equal(theme.art.mode, 'full')
  assert.deepEqual(Object.keys(theme.art.nodes).sort(), ['fact', 'session', 'task'])
  assert.deepEqual(theme.edges.work, { color: '@agent', width: 2, dash: 4, gap: 3, gapColor: '#ffffff' })
  assert.equal(theme.marks.working.style, 'sparkle')
  assert.equal(theme.nodeSize, 1.2)
  assert.equal(theme.label, '@ink')
})

test('format: a bad head refuses the theme; a bad entry is dropped and the rest stays', () => {
  for (const patch of [{ format: 'tram.theme/2' }, { format: 'other' }, { id: 'Bad Id' }, { name: '' }, { version: 'one' }]) {
    const r = validateTheme({ ...tiny(), ...patch })
    assert.equal(r.theme, null, JSON.stringify(patch))
    assert.ok(r.errors.length)
  }
  assert.equal(validateTheme([]).theme, null)
  const doc = tiny()
  doc.art.nodes.task.states.done.svg = SVG('<foreignObject/>')
  doc.art.nodes.wave = { svg: SVG('<script/>') }
  doc.art.nodes.dragon = { svg: SVG('') }
  doc.colors.dark.background = '#000000'
  doc.colors.dark.done = 'red'
  doc.edges.work.width = 99
  doc.marks.confetti = {}
  doc.extra = 1
  const { theme, warnings } = validateTheme(doc)
  assert.equal(theme.art.nodes.task.states.done, undefined)
  assert.ok(theme.art.nodes.task.svg)
  assert.equal(theme.art.nodes.wave, undefined)
  assert.equal(theme.colors.dark.background, undefined)
  assert.equal(theme.colors.dark.done, undefined)
  assert.equal(theme.edges.work.width, undefined)
  for (const w of ['art.nodes.task.states.done dropped (foreignObject)', 'art.nodes.wave dropped (script)', 'art.nodes.dragon: unknown node kind',
    "colors.dark.background: a theme keeps Orca's background in v1", 'marks.confetti: unknown mark', 'extra: unknown key, ignored']) {
    assert.ok(warnings.includes(w), w)
  }
})

test('format: every kind in every state fits the drawing limit; theme.json size is capped', () => {
  const doc = tiny()
  const states = Object.fromEntries(['new', 'defined', 'progress', 'blocked', 'done', 'canceled', 'archived'].map((s) => [s, { svg: SVG('<circle r="3"/>') }]))
  doc.art.nodes = Object.fromEntries(['realm', 'core', 'trunk', 'branch', 'fact', 'summary', 'tsummary', 'project', 'wave', 'task', 'session', 'sub', 'subtask']
    .map((k) => [k, { svg: SVG('<circle r="3"/>'), states }]))
  const { theme, warnings } = validateTheme(doc)
  const count = Object.values(theme.art.nodes as Record<string, any>).reduce((n, e) => n + (e.svg ? 1 : 0) + Object.keys(e.states).length, 0)
  assert.equal(count, 13 * 8)
  assert.ok(count <= THEME_LIMITS.variants)
  assert.deepEqual(warnings, [])
  assert.match(validateTheme({ ...tiny(), description: 'x'.repeat(THEME_LIMITS.jsonBytes) }).errors[0], /larger than/)
})

test('art: kind.state, then kind, then the built-in; tokens become the mode\'s colours', () => {
  const { theme } = validateTheme(tiny())
  const art = new ThemeArt(theme, resolveTheme('dark', '#e6e6e6', '#1e1e1e', theme.colors.dark))
  const done = decodeURIComponent(art.imageUrl({ kind: 'task', type: 'task', stage: 'done' }))
  const open = decodeURIComponent(art.imageUrl({ kind: 'task', type: 'task', stage: 'progress' }))
  assert.match(done, /fill="#f43f5e"/) // @state of a done task: the theme's own done colour
  assert.match(done, /stroke="#1e1e1e"/) // @paper
  assert.match(open, new RegExp(`fill="${DARK.progress}"`))
  assert.equal(open.includes('@'), false)
  assert.equal(art.imageUrl({ kind: 'wave', type: 'wave', stage: 'new' }), '') // no art: built-in glyph
  assert.equal(artKey({ kind: 'task', type: 'subtask' }), 'subtask')
  assert.equal(art.full, true)
  assert.equal(new ThemeArt(null, DARK).any, false)
  assert.ok(art.allGraphUrls().length >= 3)
})

test('art: a subtask falls back to task art and a sub-agent to the main agent\'s, before the built-in', () => {
  const { theme } = validateTheme(tiny())
  const art = new ThemeArt(theme, resolveTheme('dark', '#e6e6e6', '#1e1e1e', theme.colors.dark))
  const sub = (stage: string) => ({ kind: 'task', type: 'subtask', stage })
  assert.deepEqual(artSource(theme, 'subtask', 'done'), { from: 'task', state: true })
  assert.deepEqual(artSource(theme, 'subtask', 'progress'), { from: 'task', state: false })
  assert.deepEqual(artSource(theme, 'sub', 'progress'), { from: 'session', state: false })
  assert.equal(artSource(theme, 'wave', 'new'), null)
  assert.match(decodeURIComponent(art.imageUrl(sub('done'))), /fill="#f43f5e"/) // task's done drawing, subtask's colour
  assert.notEqual(art.imageUrl({ kind: 'sub', type: 'subagent', stage: 'progress' }), '')
  // A kind's own art wins over the borrowed one, state drawings included.
  const own = validateTheme({ ...tiny(), art: { mode: 'full', nodes: { ...tiny().art.nodes, subtask: { svg: SVG('<rect x="2" y="2" width="20" height="20"/>') } } } }).theme
  assert.deepEqual(artSource(own, 'subtask', 'done'), { from: 'subtask', state: false })
  assert.equal(artSource({ art: { nodes: { session: { svg: 'x' } } } }, 'session', 'new')?.from, 'session') // no fallback the other way
  assert.equal(artSource({ art: { nodes: { sub: { svg: 'x' } } } }, 'session', 'new'), null)
})

test('art: full art is drawn on its own unclipped box; glyph art and plain nodes keep the kind\'s shape', () => {
  assert.equal(drawnShape('triangle', true, true), FULL_ART_SHAPE)
  assert.equal(drawnShape('circle', true, true), FULL_ART_SHAPE)
  assert.equal(drawnShape('triangle', true, false), 'triangle') // no art (or dimmed): the built-in look
  assert.equal(drawnShape('triangle', false, true), 'triangle') // glyph mode sits inside the shape
})

test('version: the worker refuses exactly what the panel refuses', () => {
  assert.equal(String(WORKER_VERSION_RE), String(VERSION_RE))
})

test('art: glyph-mode drawings sit where the built-in glyph sits; full art fills the node', () => {
  assert.deepEqual(placedViewBox([0, 0, 24, 24], 'circle', 'full'), [0, 0, 24, 24])
  const [x, , w] = placedViewBox([0, 0, 24, 24], 'circle', 'glyph')
  assert.ok(Math.abs(x + 5.28) < 1e-9 && Math.abs(w - 34.56) < 1e-9)
  const tri = placedViewBox([0, 0, 24, 24], 'triangle', 'glyph')
  assert.ok(Math.abs(tri[2] - 42 * 1.44) < 1e-9)
})

const memoryStorage = (init: Record<string, unknown> = {}) => {
  const data = new Map<string, unknown>(Object.entries(init))
  return { data, get: async (k: string) => data.get(k) ?? null, set: async (k: string, v: unknown) => { data.set(k, JSON.parse(JSON.stringify(v))) } }
}
const stored = (...docs: Record<string, any>[]) => ({ list: docs.map((doc) => ({ id: doc.id, name: doc.name, version: doc.version, source: `${doc.id}.zip`, doc, warnings: [] })) })

test('store: imported packages are listed, picked, refused ones are not; a removed pick falls back', async () => {
  const storage = memoryStorage({ [IMPORTED_KEY]: stored(tiny(), { ...tiny(), id: 'newer', format: 'tram.theme/2' }) })
  const store = await new ThemeStore(storage).load()
  assert.deepEqual(store.packages.map((p: { id: string; errors: string[] }) => [p.id, p.errors.length > 0]), [['pkg:tiny', false], ['pkg:newer', true]])
  await store.select('pkg:newer')
  assert.equal(store.current, 'orca')
  await store.select('pkg:tiny')
  assert.equal(store.activePackage().id, 'tiny')
  assert.equal(store.active().dark.done, '#f43f5e')
  storage.data.set(IMPORTED_KEY, { list: [] })
  await store.reloadPackages()
  assert.equal(store.current, 'orca')
  assert.equal(store.activePackage(), null)
  storage.data.set(IMPORTED_KEY, stored(tiny()))
  await store.reloadPackages()
  assert.equal(store.current, 'pkg:tiny') // imported again: the saved pick comes back
})

test('package extras: label, edge looks, working mark and node size resolve to hex', () => {
  const { theme } = validateTheme(tiny())
  const palette = resolvePackage(DARK, theme)
  assert.equal(palette.label, DARK.text)
  assert.deepEqual(palette.edgeLooks.work, { color: DARK.agent, gapColor: '#ffffff', size: 2, dash: 4, gap: 3 })
  assert.deepEqual(edgeLook({ type: 'task' }, palette), { color: DARK.agent, size: 2, gapColor: '#ffffff', dash: 4, gap: 3 })
  assert.deepEqual(edgeLook({ type: 'task' }, DARK), { color: DARK.agent, size: 2.2 }) // the default is untouched
  assert.equal(palette.working.style, 'sparkle')
  assert.equal(palette.nodeSize, 1.2)
  assert.equal(resolvePackage(DARK, null), DARK)
})

test('package log line: one line naming the problems, none for a clean theme', () => {
  assert.equal(packageLogLine({ pkgId: 'tiny', errors: [], warnings: [] }), null)
  assert.equal(packageLogLine({ pkgId: 'x', errors: ['format must be "tram.theme/1"'], warnings: [] }), 'theme x: refused, default kept (format must be "tram.theme/1")')
  assert.match(packageLogLine({ pkgId: 'x', errors: [], warnings: ['art.nodes.task dropped (script)'] }), /^theme x: 1 problem\(s\): art.nodes.task dropped \(script\)$/)
})
