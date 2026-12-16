// The bundled theme sources (themes/christmas, themes/big-icons): every drawing passes the panel's
// checks with nothing dropped, every node kind has art, and the colours keep 3:1 on Orca's backgrounds.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assert, test } from 'orca/testing'
// @ts-expect-error plain JS module without type declarations
import { ART_KEYS, validateTheme } from '../panel/tram/theme-format.js'
// @ts-expect-error plain JS module without type declarations
import { resolveTheme } from '../panel/tram/themes.js'
// @ts-expect-error plain JS module without type declarations
import { resolvePackage } from '../panel/tram/theme-packages.js'

const themes = join(dirname(fileURLToPath(import.meta.url)), '../themes')

function bundled(id: string): Record<string, any> {
  const dir = join(themes, id)
  const doc = JSON.parse(readFileSync(join(dir, 'theme.json'), 'utf8'))
  const read = (entry: Record<string, unknown>) => {
    if (entry.file) entry.svg = readFileSync(join(dir, entry.file as string), 'utf8')
    delete entry.file
  }
  for (const entry of Object.values(doc.art.nodes) as Record<string, any>[]) {
    read(entry)
    for (const v of Object.values(entry.states ?? {}) as Record<string, unknown>[]) read(v)
  }
  return doc
}

const luminance = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}
const contrast = (a: string, b: string) => {
  const [lo, hi] = [luminance(a), luminance(b)].sort((x, y) => x - y)
  return (hi + 0.05) / (lo + 0.05)
}

for (const id of ['christmas', 'big-icons']) {
  test(`${id} theme: passes the checks with nothing dropped and has art for every kind`, () => {
    const { theme, errors, warnings } = validateTheme(bundled(id))
    assert.deepEqual(errors, [])
    assert.deepEqual(warnings, [])
    // subtask and sub may borrow task's and session's art (theme-format fallback)
    const borrowed: Record<string, string> = { subtask: 'task', sub: 'session' }
    for (const key of ART_KEYS) assert.ok(theme.art.nodes[key] ?? theme.art.nodes[borrowed[key]], `art for ${key}`)
    assert.equal(theme.art.mode, 'full')
  })

  test(`${id} theme: palette and edge colours keep 3:1 on Orca dark and light`, () => {
    const { theme } = validateTheme(bundled(id))
    for (const [mode, fg, bg] of [['dark', '#e6e6e6', '#1e1e1e'], ['light', '#1f2328', '#ffffff']]) {
      const palette = resolvePackage(resolveTheme(mode, fg, bg, theme.colors[mode] ?? {}), theme)
      for (const key of Object.keys(theme.colors[mode] ?? {})) assert.ok(contrast(palette[key], bg) >= 3, `${mode} ${key}`)
      // Only the theme's own edge colours; an edge with a width only keeps the built-in colour.
      for (const [kind, look] of Object.entries(palette.edgeLooks) as [string, { color?: string }][]) {
        if (look.color) assert.ok(contrast(look.color, bg) >= 3, `${mode} edge ${kind} ${look.color}`)
      }
    }
  })
}

test('big-icons theme: larger nodes and thicker lines than the built-in look, colours left to Follow Orca', () => {
  const { theme } = validateTheme(bundled('big-icons'))
  assert.ok(theme.nodeSize >= 1.5, `nodeSize ${theme.nodeSize}`)
  assert.deepEqual(theme.colors, { dark: {}, light: {} })
  for (const look of Object.values(theme.edges) as { width: number }[]) assert.ok(look.width >= 1.6)
})

test('big-icons theme: plain outlined silhouettes, one per kind, no state drawings or inner marks', () => {
  const doc = bundled('big-icons')
  for (const [kind, entry] of Object.entries(doc.art.nodes) as [string, Record<string, any>][]) {
    assert.equal(entry.states, undefined, `${kind} has no per-state drawings (the state is the @state colour)`)
    const shapes = entry.svg.match(/<(circle|rect|path|polygon|line|polyline|ellipse)\b[^>]*>/g) ?? []
    assert.equal(shapes.length, 1, `${kind}: one silhouette`)
    assert.match(shapes[0], /fill="@state"/, `${kind}: filled with the state colour`)
    assert.match(shapes[0], /stroke="@ink" stroke-width="2.5"/, `${kind}: thick @ink outline`)
    assert.ok(!entry.svg.includes('@paper'), `${kind}: no inner mark`)
  }
})
