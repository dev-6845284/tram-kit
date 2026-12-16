// The Motion setting (orca-plugin.json): the panel asks for it at start and hears when it changes.
// It is about the panel only, so changing it never runs the export again.
import type { MotionMode } from '../protocol'

export const MOTION_SETTING = 'motion'

/** The Motion setting from raw settings: a known mode, else 'auto'. */
export function motionSetting(raw: Record<string, unknown> | null | undefined): MotionMode {
  const value = raw?.[MOTION_SETTING]
  return value === 'always' || value === 'never' ? value : 'auto'
}
