// The active theme of the panel: resolves the palette for Orca's mode (themes.js), folds in an
// imported package's extras and art (theme-packages.js, art.js), hands both to the graph, and runs
// the theme drawer's actions (pick, edit, add a package with the file picker, remove, snowfall).
import { ThemeArt } from './art.js'
import { keepFocus } from './keep-focus.js'
import { Snow } from './snow.js'
import { editingDraft, renderThemes } from './theme-editor.js'
import { loadImportStatus, packageLogLine, resolvePackage } from './theme-packages.js'
import { contrastTheme } from './contrast.js'
import { orcaBase, resolveTheme, ThemeStore } from './themes.js'
import { refusal, uploadTheme } from './theme-upload.js'

const SNOW_KEY = 'themes.snow'

export class ThemeControl {
  /** `onChange()`: redraw what depends on the theme; `log(text)`: one line to `orca plugin logs`. */
  constructor(api, view, stage, { onChange, log, reducedMotion, highContrast = false }) {
    Object.assign(this, { api, view, onChange, log })
    this.store = new ThemeStore(api.storage, { onError: (e) => this.log(`custom themes not stored: ${e?.message ?? e}`) })
    this.base = null
    this.theme = null
    this.art = null
    this.status = null
    this.busy = ''
    this.snowOn = false
    this.logged = new Set()
    this.snow = new Snow(stage, reducedMotion)
    this.reducedMotion = reducedMotion
    this.highContrast = highContrast
  }

  async load() {
    await this.store.load()
    this.status = await loadImportStatus(this.api.storage)
    this.snowOn = (await this.api.storage.get(SNOW_KEY).catch(() => null)) === true
    this.api.plugin.on('tram.themes', (status) => void this.imported(status))
  }

  /** Motion turned off or on: snowfall stops, or starts again when it is switched on. */
  setReducedMotion(reduced) {
    this.reducedMotion = reduced
    this.snow.reducedMotion = reduced
    if (this.theme) this.snow.set(this.snowOn ? this.theme.snow : null)
  }

  /** The theme in use (a draft while the editor is open) for Orca's current mode. */
  apply() {
    this.base = orcaBase()
    const draft = editingDraft()
    const active = draft && draft.id === this.store.current ? draft : this.store.active()
    const pkg = this.store.activePackage()
    const palette = resolveTheme(this.base.mode, this.base.fg, this.base.bg, active[this.base.mode])
    const theme = resolvePackage(palette, pkg)
    this.theme = this.highContrast ? contrastTheme(theme) : theme
    this.art = pkg ? new ThemeArt(pkg, palette) : null
    document.documentElement.style.setProperty('--stage-bg', this.theme.background)
    void this.view.setTheme(this.theme, this.art)
    this.snow.set(this.snowOn ? this.theme.snow : null)
    this.logOnce(this.store.active())
  }

  /** A package's problems go to the log once per version and session. */
  logOnce(entry) {
    if (!entry?.pkgId) return
    const key = `${entry.pkgId}@${entry.version}`
    const line = packageLogLine(entry)
    if (!line || this.logged.has(key)) return
    this.logged.add(key)
    this.log(line)
  }

  /** The worker imported (or refused) a package: read the list again and redraw. */
  async imported(status) {
    this.status = status
    await this.store.reloadPackages()
    if (status?.ok && status.id) {
      const pkg = this.store.byId(`pkg:${status.id}`)
      if (pkg) this.logOnce(pkg)
    }
    this.onChange()
  }

  /** Sends a picked .zip to the worker; the drawer shows "Adding…" until the outcome is in. */
  async add(file) {
    this.busy = String(file.name ?? 'theme')
    this.onChange()
    let status
    try {
      status = await uploadTheme(file, (name, input) => this.api.plugin.request(name, input))
    } catch (error) {
      status = refusal(file.name, error?.message ?? String(error))
      this.log(`theme add: ${status.message}`)
    }
    this.busy = ''
    await this.imported(status)
  }

  /** Redraws the drawer; a focused field (theme name, a colour) keeps focus through the redraw. */
  draw(root) {
    keepFocus(root, () => this.drawNow(root))
  }

  drawNow(root) {
    renderThemes(root, this.store, this.base, {
      changed: () => this.onChange(),
      preview: () => { this.apply(); this.onChange(false) },
      mode: () => this.base.mode,
      addPackage: (file) => void this.add(file),
      busy: () => this.busy,
      removePackage: (id) => void this.api.plugin.request('tram.themeRemove', { id }).then(() => this.imported(this.status)).catch((e) => this.log(`theme remove: ${e.message}`)),
      importStatus: () => this.status,
      snow: () => this.snowOn,
      setSnow: (on) => {
        this.snowOn = on
        void this.api.storage.set(SNOW_KEY, on).catch(() => {})
        this.snow.set(on ? this.theme.snow : null)
      }
    })
  }
}
