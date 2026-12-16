// Whether the panel animates: the plugin's Motion setting (Settings → Plugins → TRAM Kit) over the
// system's reduced-motion preference. 'auto' follows the system (Windows: Settings → Accessibility →
// Visual effects → Animation effects), 'always' animates anyway, 'never' keeps everything still.

export const MOTION_MODES = ['auto', 'always', 'never']

/** A known mode, else 'auto'. */
export function motionMode(value) {
  return MOTION_MODES.includes(value) ? value : 'auto'
}

/** Whether to reduce motion for `mode` when the system does (`systemReduces`) or does not ask for it. */
export function reduceMotion(mode, systemReduces) {
  const m = motionMode(mode)
  return m === 'never' || (m === 'auto' && Boolean(systemReduces))
}
