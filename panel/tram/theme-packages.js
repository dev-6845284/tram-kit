// Imported theme packages, as the worker keeps them in storage (src/worker/theme-import.ts),
// checked again here with the panel's rules (theme-format.js), and their extras folded into the
// resolved palette: label colour, edge looks, the working mark, snowfall and the node-size factor.
import { validateTheme } from './theme-format.js'

export const IMPORTED_KEY = 'themes.imported'
export const STATUS_KEY = 'themes.importStatus'
/** Theme ids of imported packages carry this prefix, so they never clash with custom themes. */
export const PKG = 'pkg:'

/**
 * The imported packages: { id, name, version, source, theme, errors, warnings } each; `theme` is
 * null (and `errors` says why) when the panel refuses one.
 */
export async function loadPackages(storage) {
  const saved = await storage.get(IMPORTED_KEY).catch(() => null)
  const list = Array.isArray(saved?.list) ? saved.list : []
  return list.filter((p) => p && typeof p.id === 'string').map((p) => {
    const { theme, errors, warnings } = validateTheme(p.doc)
    return {
      id: `${PKG}${p.id}`, pkgId: p.id, name: String(p.name ?? p.id), version: String(p.version ?? ''), source: String(p.source ?? ''),
      theme, errors, warnings: [...(Array.isArray(p.warnings) ? p.warnings.map(String) : []), ...warnings],
      dark: theme?.colors.dark ?? {}, light: theme?.colors.light ?? {}
    }
  })
}

export async function loadImportStatus(storage) {
  const status = await storage.get(STATUS_KEY).catch(() => null)
  return status && typeof status === 'object' ? status : null
}

/** A colour value of the theme ('#hex' or '@token') as hex in `palette`. */
export function tokenHex(value, palette) {
  if (!value) return null
  if (value[0] === '#') return value
  const name = value.slice(1)
  const map = { ink: palette.text, paper: palette.background, state: palette.text }
  return map[name] ?? palette[name] ?? palette.text
}

function edgeLooks(edges, palette) {
  const out = {}
  for (const [kind, look] of Object.entries(edges ?? {})) {
    const clean = {}
    if (look.color) clean.color = tokenHex(look.color, palette)
    if (look.gapColor) clean.gapColor = tokenHex(look.gapColor, palette)
    if (look.width !== undefined) clean.size = look.width
    if (look.dash !== undefined) clean.dash = look.dash
    if (look.gap !== undefined) clean.gap = look.gap
    out[kind] = clean
  }
  return out
}

/** `palette` (themes.js resolveTheme) with a checked package theme's extras; the same palette when there is none. */
export function resolvePackage(palette, theme) {
  if (!theme) return palette
  return {
    ...palette,
    label: tokenHex(theme.label, palette) ?? undefined,
    edgeLooks: edgeLooks(theme.edges, palette),
    working: { style: theme.marks.working.style, color: tokenHex(theme.marks.working.color, palette) },
    snow: theme.marks.snow ? { ...theme.marks.snow, color: tokenHex(theme.marks.snow.color, palette) } : null,
    nodeSize: theme.nodeSize
  }
}

/** One log line for a package's dropped or ignored entries (or null when it is clean). */
export function packageLogLine(pkg) {
  if (pkg.errors.length) return `theme ${pkg.pkgId}: refused, default kept (${pkg.errors.join('; ')})`
  if (!pkg.warnings.length) return null
  return `theme ${pkg.pkgId}: ${pkg.warnings.length} problem(s): ${pkg.warnings.slice(0, 5).join('; ')}${pkg.warnings.length > 5 ? '; …' : ''}`
}
