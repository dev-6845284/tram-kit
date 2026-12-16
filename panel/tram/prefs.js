// The panel's display settings, live: Motion (motion-pref.js), Text size and High contrast graph
// (display-pref.js), each over what the system asks for (reduced motion, more contrast, forced
// colours) and, for Follow editor font, Orca's editor typography. The worker passes the settings
// (`tram.motion`, `tram.display`) and tells the panel when one changes, without a new export.
import { contrastMode, highContrast, textScale, textSizeMode, BASE_PX } from './display-pref.js'
import { motionMode, reduceMotion } from './motion-pref.js'

const TYPOGRAPHY = 'editor.readTypography'

export class PanelPrefs {
  constructor(api) {
    this.api = api
    this.motion = 'auto'
    this.textSize = 'orca'
    this.contrast = 'off'
    this.editorPx = null
    this.watchingEditor = false
    this.parts = null
    this.media = {
      motion: matchMedia('(prefers-reduced-motion: reduce)'),
      more: matchMedia('(prefers-contrast: more)'),
      forced: matchMedia('(forced-colors: active)')
    }
  }

  get reducedMotion() { return reduceMotion(this.motion, this.media.motion.matches) }
  get highContrast() { return highContrast(this.contrast, { more: this.media.more.matches, forced: this.media.forced.matches }) }
  get textScale() { return textScale(this.textSize, this.editorPx) }

  /** Reads the settings from the worker (defaults when it does not answer) and sets the page's text scale and motion class. */
  async load() {
    const ask = (name) => this.api.plugin.request(name).catch(() => null)
    const [motion, display] = await Promise.all([ask('tram.motion'), ask('tram.display')])
    this.motion = motionMode(motion?.motion)
    this.setDisplay(display)
    await this.followEditor()
    this.applyText()
    document.documentElement.classList.toggle('reduce-motion', this.reducedMotion)
    return this
  }

  setDisplay(display) {
    this.textSize = textSizeMode(display?.textSize)
    this.contrast = contrastMode(display?.contrast)
  }

  /** Follow editor font: reads Orca's editor font size and listens for changes (once); an Orca without it keeps the default size. */
  async followEditor() {
    if (this.textSize !== 'editor') return
    const host = this.api.host
    if (!host?.call || (typeof host.has === 'function' && !host.has(TYPOGRAPHY))) return
    try {
      this.editorPx = (await host.call('editor.readTypography'))?.fontSize ?? null
    } catch (error) {
      this.editorPx = null
    }
    if (this.watchingEditor) return
    this.watchingEditor = true
    try {
      this.api.on('editor.typography.changed', (t) => {
        this.editorPx = t?.fontSize ?? this.editorPx
        this.applyText()
      })
    } catch {
      // An Orca that cannot deliver the event: the size read now stays until the panel reloads.
    }
  }

  /** The text scale on the page (tram.css rem) and the graph's labels. */
  applyText() {
    const scale = this.textScale
    document.documentElement.style.setProperty('--text-scale', String(scale))
    this.parts?.view.setLabelSize(BASE_PX * scale)
  }

  /** Motion on or off, live: page transitions, the graph, snowfall. */
  applyMotion() {
    const reduced = this.reducedMotion
    document.documentElement.classList.toggle('reduce-motion', reduced)
    this.parts.view.setReducedMotion(reduced)
    this.parts.themes.setReducedMotion(reduced)
  }

  /** High contrast on or off, or forced colours changed: the theme is resolved again. */
  applyContrast() {
    this.parts.themes.highContrast = this.highContrast
    this.parts.retheme()
  }

  /** Hands over the graph view, the theme control and `retheme()`, and starts listening. */
  attach({ view, themes, retheme }) {
    this.parts = { view, themes, retheme }
    this.applyText()
    const { api, media } = this
    media.motion.addEventListener('change', () => this.applyMotion())
    media.more.addEventListener('change', () => this.applyContrast())
    media.forced.addEventListener('change', () => this.applyContrast())
    api.plugin.on('tram.motion', (change) => {
      this.motion = motionMode(change?.motion)
      this.applyMotion()
    })
    api.plugin.on('tram.display', async (change) => {
      this.setDisplay(change)
      await this.followEditor()
      this.applyText()
      this.applyContrast()
    })
  }
}
