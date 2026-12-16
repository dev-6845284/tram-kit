// The panel's display settings (Settings → Plugins → TRAM Kit), as pure functions so they can be
// tested in Node. Text size: 'orca' leaves the panel at its own size, so only Orca's UI zoom scales
// it; 'editor' makes the panel's body text as big as Orca's file editor font (editor zoom included);
// a percentage scales every text and the graph labels from the 12 px default. High contrast graph:
// 'on' lifts graph colours to WCAG contrast, 'auto' follows the system (prefers-contrast: more or
// forced colours), 'off' keeps the theme as it is.

/** The panel's default body text size in CSS px; every other size is relative to it (tram.css rem). */
export const BASE_PX = 12
export const TEXT_SIZES = ['orca', 'editor', '90', '100', '110', '125', '150']
export const CONTRAST_MODES = ['off', 'on', 'auto']
// An editor font outside this range (a huge editor zoom) is clamped: the panel stays usable.
const EDITOR_SCALE = [0.75, 2]

/** A known Text size, else 'orca'. */
export function textSizeMode(value) {
  return TEXT_SIZES.includes(value) ? value : 'orca'
}

/** A known High contrast graph mode, else 'off'. */
export function contrastMode(value) {
  return CONTRAST_MODES.includes(value) ? value : 'off'
}

/**
 * The factor for the panel's text sizes: 1 for 'orca', the percentage for a fixed size, and for
 * 'editor' the editor font size over BASE_PX (1 while Orca has not said, or cannot say, what it is).
 */
export function textScale(mode, editorPx) {
  const m = textSizeMode(mode)
  if (m === 'orca') return 1
  if (m === 'editor') {
    const px = Number(editorPx)
    if (!Number.isFinite(px) || px <= 0) return 1
    return Math.min(EDITOR_SCALE[1], Math.max(EDITOR_SCALE[0], px / BASE_PX))
  }
  return Number(m) / 100
}

/** Whether the graph is drawn in high contrast for `mode` and what the system asks for. */
export function highContrast(mode, { more = false, forced = false } = {}) {
  const m = contrastMode(mode)
  return m === 'on' || (m === 'auto' && (Boolean(more) || Boolean(forced)))
}
