// Built-in colour-blind safe themes (panel/tram/palettes.js): contrast on Orca's backgrounds, and
// stage colours that stay apart under simulated colour blindness (tools/cvd.mjs).
import { assert, test } from 'orca/testing'
// @ts-expect-error plain JS module without type declarations
import { BACKGROUNDS, closestPair, deltaE2000, lab, simulate, STAGE_KEYS } from '../tools/cvd.mjs'
// @ts-expect-error plain JS module without type declarations
import { BUILTIN_TARGETS, BUILTIN_THEMES } from '../panel/tram/palettes.js'
// @ts-expect-error plain JS module without type declarations
import { DEFAULTS, resolveTheme, ThemeStore } from '../panel/tram/themes.js'
// @ts-expect-error plain JS module without type declarations
import { contrast, glyph, legendModel } from '../panel/tram/style.js'

/** Smallest CIEDE2000 between two stage colours a built-in theme must keep, per simulation. */
const MIN_DE = 15
const memoryStorage = () => {
  const data = new Map<string, unknown>()
  return { get: async (k: string) => data.get(k) ?? null, set: async (k: string, v: unknown) => { data.set(k, JSON.parse(JSON.stringify(v))) } }
}

test('CIEDE2000 matches the Sharma et al. reference pairs', () => {
  assert.ok(Math.abs(deltaE2000([50, 2.6772, -79.7751], [50, 0, -82.7485]) - 2.0425) < 1e-3)
  assert.ok(Math.abs(deltaE2000([50, 2.5, 0], [73, 25, -18]) - 27.1492) < 1e-3)
  assert.ok(Math.abs(deltaE2000([2.0776, 0.0795, -1.135], [0.9033, -0.0636, -0.5514]) - 0.9082) < 1e-3)
})

test('simulation: normal is the identity, protan folds red and green together', () => {
  assert.ok(simulate('#336699', 'normal').every((c: number, i: number) => Math.abs(c - [0x33, 0x66, 0x99][i] / 255) < 1e-9))
  const de = deltaE2000(lab(simulate('#d62728', 'protan')), lab(simulate('#7f7f00', 'protan')))
  assert.ok(de < deltaE2000(lab(simulate('#d62728', 'normal')), lab(simulate('#7f7f00', 'normal'))))
})

test('built-in themes keep 3:1 contrast and distinct colours in both modes', () => {
  for (const theme of BUILTIN_THEMES) {
    for (const mode of ['dark', 'light'] as const) {
      assert.deepEqual(Object.keys(theme[mode]).sort(), Object.keys(DEFAULTS[mode]).sort(), `${theme.id} ${mode} keys`)
      const colors = Object.values(theme[mode]) as string[]
      assert.equal(new Set(colors).size, colors.length, `${theme.id} ${mode} distinct`)
      const resolved = resolveTheme(mode, mode === 'dark' ? '#e6e6e6' : '#1f2328', BACKGROUNDS[mode], theme[mode])
      for (const key of [...STAGE_KEYS, 'memory', 'summary', 'agent']) {
        const ratio = contrast(resolved[key], resolved.background)
        assert.ok(ratio >= 3, `${theme.id} ${mode} ${key}: ${ratio.toFixed(2)}`)
      }
    }
  }
})

test('built-in themes keep stage colours apart under the colour blindness they target', () => {
  for (const theme of BUILTIN_THEMES) {
    for (const mode of ['dark', 'light'] as const) {
      for (const kind of BUILTIN_TARGETS[theme.id]) {
        const p = closestPair(theme[mode], STAGE_KEYS, kind)
        assert.ok(p.de >= MIN_DE, `${theme.id} ${mode} ${kind}: ${p.a}/${p.b} ΔE ${p.de.toFixed(1)}`)
      }
    }
  }
})

test('built-in themes are picked like Follow Orca and cannot be changed or removed', async () => {
  const store = await new ThemeStore(memoryStorage()).load()
  await store.select('cvd')
  assert.equal(store.active().name, 'Colour-blind safe')
  assert.equal(store.update('cvd', { name: 'x' }), null)
  await store.remove('cvd')
  assert.equal(store.current, 'cvd')
  const copy = store.create('Mine')
  assert.equal(copy.dark.blocked, store.byId('cvd').dark.blocked)
  const again = await new ThemeStore(memoryStorage()).load()
  assert.equal(again.byId('cvd-tritan').light.done, BUILTIN_THEMES[1].light.done)
})

test('a waiting task has its own icon and legend entry, not only a colour', () => {
  const task = { key: 't', kind: 'task', type: 'task', stage: 'blocked' }
  assert.equal(glyph(task), 'hourglass')
  assert.equal(glyph({ ...task, type: 'subtask' }), 'hourglass')
  const model = legendModel([task, { key: 'u', kind: 'task', type: 'task', stage: 'new' }], [])
  assert.deepEqual(model.types.map((t: { id: string }) => t.id), ['task', 'task-blocked'])
})
