// The Text size and High contrast graph settings (display-pref.js, contrast.js, src/worker/display.ts)
// and the forced-colours path of the theme base (themes.js baseFrom).
import { assert, test } from 'orca/testing'
// @ts-expect-error plain JS module without type declarations
import { contrastMode, highContrast, textScale, textSizeMode } from '../panel/tram/display-pref.js'
// @ts-expect-error plain JS module without type declarations
import { contrastTheme, liftTo, TARGETS, TEXT_RATIO, LINE_RATIO } from '../panel/tram/contrast.js'
// @ts-expect-error plain JS module without type declarations
import { contrast, EDGE_KINDS, kindLook } from '../panel/tram/style.js'
// @ts-expect-error plain JS module without type declarations
import { baseFrom, resolveTheme } from '../panel/tram/themes.js'
// @ts-expect-error plain JS module without type declarations
import { BUILTIN_THEMES } from '../panel/tram/palettes.js'
// @ts-expect-error plain JS module without type declarations
import { labelSize, setLabelSize, shortTitle } from '../panel/tram/labels.js'
import { displaySettings } from '../src/worker/display'

type Theme = Record<string, unknown> & { background: string; mode: string; highContrast?: boolean }
const BASES = { dark: ['#e6e6e6', '#1e1e1e'], light: ['#1f2328', '#ffffff'] } as const
/** Follow Orca and both colour-blind built-ins, in light and dark, plus a forced-colours black Canvas. */
function themes(): Theme[] {
  const out: Theme[] = []
  for (const mode of ['dark', 'light'] as const) {
    const [fg, bg] = BASES[mode]
    out.push(resolveTheme(mode, fg, bg))
    for (const t of BUILTIN_THEMES) out.push(resolveTheme(mode, fg, bg, t[mode]))
  }
  out.push(resolveTheme('dark', '#ffffff', '#000000'))
  return out
}

test('text size: Follow Orca is 1, percentages scale, unknown values follow Orca', () => {
  assert.equal(textScale('orca', 20), 1)
  assert.equal(textScale('150'), 1.5)
  assert.equal(textScale('90'), 0.9)
  assert.equal(textScale('huge'), 1)
  assert.equal(textSizeMode('huge'), 'orca')
  assert.equal(textSizeMode(undefined), 'orca')
})

test('text size: Follow editor font matches the editor size, clamped, and 1 until Orca says', () => {
  assert.equal(textScale('editor', 12), 1)
  assert.equal(textScale('editor', 18), 1.5)
  assert.equal(textScale('editor', 4), 0.75)
  assert.equal(textScale('editor', 60), 2)
  assert.equal(textScale('editor', null), 1)
  assert.equal(textScale('editor', 'x'), 1)
})

test('high contrast: on, off, and follow system on more contrast or forced colours', () => {
  assert.equal(highContrast('on'), true)
  assert.equal(highContrast('off', { more: true, forced: true }), false)
  assert.equal(highContrast('auto', {}), false)
  assert.equal(highContrast('auto', { more: true }), true)
  assert.equal(highContrast('auto', { forced: true }), true)
  assert.equal(contrastMode('maybe'), 'off')
  assert.equal(highContrast('maybe', { more: true }), false)
})

test('display settings: the worker reads both, blank or unknown values fall back', () => {
  assert.deepEqual(displaySettings({ textSize: '125', highContrast: 'auto' }), { textSize: '125', contrast: 'auto' })
  assert.deepEqual(displaySettings({ textSize: 'editor', highContrast: 'on' }), { textSize: 'editor', contrast: 'on' })
  assert.deepEqual(displaySettings({ textSize: '200', highContrast: '' }), { textSize: 'orca', contrast: 'off' })
  assert.deepEqual(displaySettings(null), { textSize: 'orca', contrast: 'off' })
})

test('liftTo: a colour that passes stays; one that fails reaches the ratio and keeps its hue side', () => {
  assert.equal(liftTo('#000000', '#ffffff', 4.5), '#000000')
  const lifted = liftTo('#c8c8ff', '#ffffff', 3)
  assert.ok(contrast(lifted, '#ffffff') >= 3)
  assert.ok(contrast(lifted, '#ffffff') < 3.2, 'only as far as needed')
  const [r, , b] = [1, 3, 5].map((i) => parseInt(lifted.slice(i, i + 2), 16))
  assert.ok(b > r, `still bluish: ${lifted}`)
})

test('high contrast: labels 4.5:1, edges, nodes, archived and cancelled 3:1, dimming 2:1 on every built-in theme', () => {
  for (const base of themes()) {
    const t = contrastTheme(base)
    const bg = t.background
    const where = `${base.mode} on ${bg}`
    assert.equal(t.highContrast, true)
    assert.ok(contrast(t.label as string, bg) >= TEXT_RATIO, `${where} label`)
    for (const [key, ratio] of Object.entries(TARGETS as Record<string, number>)) {
      assert.ok(contrast(t[key] as string, bg) >= ratio, `${where} ${key}: ${contrast(t[key] as string, bg).toFixed(2)}`)
    }
    for (const { id } of EDGE_KINDS) {
      const look = kindLook(id, t)
      assert.ok(contrast(look.color, bg) >= LINE_RATIO, `${where} edge ${id}: ${contrast(look.color, bg).toFixed(2)}`)
      assert.ok(look.size >= kindLook(id, base).size, `${where} edge ${id} not thinner`)
    }
    assert.ok(contrast(t.dim as string, bg) < contrast(t.archived as string, bg), `${where} dimming stays weaker than archived`)
  }
})

test('high contrast: keeps a theme package\'s own edge look and dashes, lifted', () => {
  const base = { ...resolveTheme('light', '#1f2328', '#ffffff'), edgeLooks: { link: { color: '#eeeeee', size: 0.5, dash: 4, gap: 2 } } }
  const look = kindLook('link', contrastTheme(base))
  assert.equal(look.dash, 4)
  assert.ok(contrast(look.color, '#ffffff') >= 3)
  assert.equal(look.size, 1)
  assert.equal(contrastTheme(null), null)
})

const id = (value: string, fallback: string) => value || fallback
test('theme base: forced colours take the page\'s Canvas and CanvasText, not Orca\'s variables', () => {
  const page = { forced: true, dark: false, bodyBg: '#000000', bodyFg: '#ffffff', orcaFg: '#1f2328', orcaBg: '#ffffff' }
  assert.deepEqual(baseFrom(page, id), { mode: 'dark', fg: '#ffffff', bg: '#000000', forced: true })
  assert.deepEqual(baseFrom({ ...page, bodyBg: '#ffffff', bodyFg: '#000000' }, id), { mode: 'light', fg: '#000000', bg: '#ffffff', forced: true })
  // Without forced colours: Orca's variables and class, with fallbacks for missing ones.
  assert.deepEqual(baseFrom({ ...page, forced: false }, id), { mode: 'light', fg: '#1f2328', bg: '#ffffff', forced: false })
  assert.deepEqual(baseFrom({ forced: false, dark: true, orcaFg: '', orcaBg: '' }, id), { mode: 'dark', fg: '#e6e6e6', bg: '#1e1e1e', forced: false })
})

test('theme base + high contrast: a forced-colours Canvas still gets every target', () => {
  const base = baseFrom({ forced: true, bodyBg: '#ffffff', bodyFg: '#000000' }, id)
  const t = contrastTheme(resolveTheme(base.mode, base.fg, base.bg))
  for (const { id: kind } of EDGE_KINDS) assert.ok(contrast(kindLook(kind, t).color, base.bg) >= LINE_RATIO, kind)
  assert.ok(contrast(t.label, base.bg) >= TEXT_RATIO)
})

test('label size: the graph label size scales the cut width of long titles', () => {
  const g = globalThis as { document?: unknown }
  g.document ??= { createElement: () => ({ getContext: () => ({ font: '', measureText: (t: string) => ({ width: t.length * 6 }) }) }) }
  const long = 'A rather long note title that will not fit in one graph label at all'
  try {
    setLabelSize(12)
    const at12 = shortTitle(long)
    assert.equal(setLabelSize(18), true)
    assert.equal(labelSize(), 18)
    assert.equal(setLabelSize(18), false)
    // The fake measure does not grow with the font, so a bigger size allows a longer cut.
    assert.ok(shortTitle(long).length > at12.length)
  } finally {
    setLabelSize(12)
  }
})
