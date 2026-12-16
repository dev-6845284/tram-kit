// High contrast graph (display-pref.js): lifts the active theme's graph colours to WCAG contrast
// against the stage background, keeping each colour's hue by mixing it towards white (dark
// backgrounds) or black (light ones) only as far as needed. Labels reach 4.5:1 (text); nodes,
// edges, archived and cancelled reach 3:1 (non-text that carries meaning), cancelled a bit more so
// it stays apart from archived; focus dimming reaches 2:1, still visibly weaker than everything
// that carries meaning. Edges are drawn thicker. Works on any theme (Follow Orca, the colour-blind
// built-ins, custom themes, packages) and on the Canvas colours of forced colours (themes.js).
import { contrast, EDGE_KINDS, kindLook, mix } from './style.js'

export const TEXT_RATIO = 4.5
export const LINE_RATIO = 3
export const DIM_RATIO = 2
/** Minimum contrast per theme key in high contrast. */
export const TARGETS = {
  new: LINE_RATIO, defined: LINE_RATIO, progress: LINE_RATIO, blocked: LINE_RATIO, done: LINE_RATIO,
  memory: LINE_RATIO, summary: LINE_RATIO, agent: LINE_RATIO, structure: LINE_RATIO,
  archived: LINE_RATIO, canceled: 3.6, link: LINE_RATIO, linkTree: LINE_RATIO,
  text: TEXT_RATIO, dim: DIM_RATIO
}
const EDGE_WIDTH = 1.5
const EDGE_MIN = 1

/** `color` ('#rrggbb') mixed towards white or black just enough to reach `ratio` on `bg`. */
export function liftTo(color, bg, ratio) {
  if (!color || contrast(color, bg) >= ratio) return color
  const towards = contrast('#ffffff', bg) >= contrast('#000000', bg) ? '#ffffff' : '#000000'
  if (contrast(towards, bg) < ratio) return towards
  let lo = 0
  let hi = 1
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2
    if (contrast(mix(towards, color, mid), bg) >= ratio) hi = mid
    else lo = mid
  }
  // mix() rounds to whole channels: step on until the rounded colour really reaches the ratio.
  let out = mix(towards, color, hi)
  while (contrast(out, bg) < ratio && hi < 1) out = mix(towards, color, (hi = Math.min(1, hi + 0.01)))
  return out
}

/** The theme with its graph colours lifted (see above) and `highContrast: true`; null stays null. */
export function contrastTheme(theme) {
  if (!theme) return theme
  const bg = theme.background
  const out = { ...theme, highContrast: true }
  for (const [key, ratio] of Object.entries(TARGETS)) if (theme[key]) out[key] = liftTo(theme[key], bg, ratio)
  out.label = liftTo(theme.label ?? out.text, bg, TEXT_RATIO)
  if (theme.working?.color) out.working = { ...theme.working, color: liftTo(theme.working.color, bg, LINE_RATIO) }
  out.edgeLooks = Object.fromEntries(EDGE_KINDS.map(({ id }) => {
    const look = kindLook(id, out)
    const gapColor = look.gapColor ? liftTo(look.gapColor, bg, LINE_RATIO) : look.gapColor
    return [id, { ...look, color: liftTo(look.color, bg, LINE_RATIO), size: Math.max(EDGE_MIN, look.size * EDGE_WIDTH), ...(gapColor ? { gapColor } : {}) }]
  }))
  return out
}
