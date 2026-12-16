// The Text size and High contrast graph settings (orca-plugin.json): like Motion, the panel asks for
// them at start and hears when they change; they are about the panel only, so changing them never
// runs the export again. panel/tram/display-pref.js turns them into a text scale and a graph look.
import type { ContrastMode, DisplaySettings, TextSize } from '../protocol'

export const TEXT_SIZE_SETTING = 'textSize'
export const CONTRAST_SETTING = 'highContrast'
export const DISPLAY_SETTINGS: readonly string[] = [TEXT_SIZE_SETTING, CONTRAST_SETTING]
const TEXT_SIZES: readonly TextSize[] = ['orca', 'editor', '90', '100', '110', '125', '150']
const CONTRAST_MODES: readonly ContrastMode[] = ['off', 'on', 'auto']

/** Both display settings from raw settings: known values, else Follow Orca and off. */
export function displaySettings(raw: Record<string, unknown> | null | undefined): DisplaySettings {
  const size = raw?.[TEXT_SIZE_SETTING]
  const contrast = raw?.[CONTRAST_SETTING]
  return {
    textSize: TEXT_SIZES.find((s) => s === size) ?? 'orca',
    contrast: CONTRAST_MODES.find((c) => c === contrast) ?? 'off'
  }
}
