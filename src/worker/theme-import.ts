// Theme packages: a .zip holding theme.json and the SVG files it names, picked with the theme
// drawer's file picker (the panel sends the bytes, theme-upload.ts). The worker reads the zip (zip.ts), puts each referenced SVG's text into
// theme.json, and keeps the result in plugin storage, where the panel's theme drawer lists it.
// The panel does the deep check (panel/tram/theme-format.js: SVG sanitiser, limits, fallbacks);
// here: the archive's safety, theme.json's head, and that every named file is there.
import { readFile, stat } from 'node:fs/promises'
import { basename, isAbsolute, posix } from 'node:path'
import type { ImportedTheme, ThemeImportResult } from '../protocol'
import { expandHome } from './config'
import { readZip, ZIP_LIMITS, ZipError } from './zip'

export const THEMES_KEY = 'themes.imported'
export const STATUS_KEY = 'themes.importStatus'
export const MAX_THEMES = 16
const JSON_BYTES = 256 * 1024
/** Same as panel/tram/theme-format.js VERSION_RE: a package the panel would refuse is refused here. */
export const VERSION_RE = /^\d+\.\d+\.\d+([-+][\w.-]{1,20})?$/
const SVG_BYTES = 8 * 1024

type Store = { get(key: string): Promise<unknown>; set(key: string, value: unknown): Promise<void> }
export type ImportHost = {
  storage: Store
  settings: { get(): Promise<Record<string, unknown>>; set?(key: string, value: string): Promise<unknown> }
  post(result: ThemeImportResult): void
  log(message: string): void
}

const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)
const wanted = (name: string) => /(^|\/)theme\.json$/.test(name) || /\.svg$/i.test(name)

/** theme.json at the root, or in the archive's one top folder (a zipped folder). */
function findThemeJson(names: string[]): string {
  const found = names.filter((n) => /(^|\/)theme\.json$/.test(n))
  const root = found.find((n) => n === 'theme.json') ?? (found.length === 1 && found[0].split('/').length === 2 ? found[0] : null)
  if (!root) throw new ZipError(found.length ? 'theme.json must be at the top of the zip (or in its one folder)' : 'no theme.json in the zip')
  return root
}

/** Replaces every `"file": "x.svg"` art entry with `"svg": <its text>`; notes what is missing. */
function resolveFiles(doc: Record<string, unknown>, svgs: Map<string, string>, dir: string, warnings: string[]): void {
  const used = new Set<string>()
  const inline = (where: string, entry: unknown) => {
    if (!isObject(entry) || entry.file === undefined) return
    const rel = typeof entry.file === 'string' ? posix.normalize(posix.join(dir, entry.file)) : ''
    const text = svgs.get(rel)
    if (text === undefined) warnings.push(`${where}: file ${JSON.stringify(entry.file)} is not an .svg in the zip`)
    else { entry.svg = text; used.add(rel) }
    delete entry.file
  }
  const nodes = isObject(doc.art) && isObject(doc.art.nodes) ? doc.art.nodes : {}
  for (const [key, entry] of Object.entries(nodes)) {
    inline(`art.nodes.${key}`, entry)
    const states = isObject(entry) && isObject(entry.states) ? entry.states : {}
    for (const [stage, variant] of Object.entries(states)) inline(`art.nodes.${key}.states.${stage}`, variant)
  }
  for (const name of svgs.keys()) if (!used.has(name)) warnings.push(`${name}: not used by theme.json`)
}

function checkHead(doc: unknown): asserts doc is Record<string, unknown> & { id: string; name: string; version: string } {
  if (!isObject(doc)) throw new ZipError('theme.json is not a JSON object')
  const major = /^tram\.theme\/(\d+)(\.\d+)?$/.exec(String(doc.format ?? ''))
  if (!major) throw new ZipError('theme.json: format must be "tram.theme/1"')
  if (major[1] !== '1') throw new ZipError(`theme.json: format ${String(doc.format)} is newer than this TRAM Kit understands`)
  if (typeof doc.id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,39}$/.test(doc.id)) throw new ZipError('theme.json: bad id')
  if (typeof doc.name !== 'string' || !doc.name.trim() || doc.name.length > 60) throw new ZipError('theme.json: bad name')
  if (typeof doc.version !== 'string' || !VERSION_RE.test(doc.version)) throw new ZipError('theme.json: version: like 1.0.0')
}

/** The theme in a package's bytes: theme.json with its SVG files inlined, and what was skipped. */
export function themeFromZip(buf: Buffer): { doc: Record<string, unknown> & { id: string; name: string; version: string }; warnings: string[] } {
  const { entries, skipped } = readZip(buf, wanted)
  const warnings = skipped.map((name) => `${name}: ignored (only theme.json and .svg files are read)`)
  const jsonName = findThemeJson(entries.map((e) => e.name))
  const dir = posix.dirname(jsonName) === '.' ? '' : posix.dirname(jsonName)
  const json = entries.find((e) => e.name === jsonName)!.data
  if (json.length > JSON_BYTES) throw new ZipError(`theme.json larger than ${JSON_BYTES / 1024} KiB`)
  let doc: unknown
  try {
    doc = JSON.parse(json.toString('utf8'))
  } catch (error) {
    throw new ZipError(`theme.json is not valid JSON (${(error as Error).message})`)
  }
  checkHead(doc)
  const svgs = new Map<string, string>()
  for (const e of entries) {
    if (e.name === jsonName) continue
    if (e.data.length > SVG_BYTES) warnings.push(`${e.name}: larger than ${SVG_BYTES / 1024} KiB, not used`)
    else svgs.set(e.name, e.data.toString('utf8'))
  }
  resolveFiles(doc, svgs, dir, warnings)
  return { doc, warnings }
}

export async function readThemes(storage: Store): Promise<ImportedTheme[]> {
  const saved = await storage.get(THEMES_KEY).catch(() => null)
  return isObject(saved) && Array.isArray(saved.list) ? (saved.list as ImportedTheme[]) : []
}

/** The old 0.6.0 setting: a path, imported once at start and then cleared (no path input any more). */
export const LEGACY_SETTING = 'themePackage'

/** Imports theme packages into storage (from the drawer's file picker) and reports each outcome (one log line). */
export class ThemeImporter {
  constructor(private readonly host: ImportHost) {}

  /** At start: a path left in the old `themePackage` setting is imported once, then the setting is cleared. */
  async startup(): Promise<ThemeImportResult | null> {
    const raw = (await this.host.settings.get().catch(() => ({} as Record<string, unknown>)))[LEGACY_SETTING]
    const path = typeof raw === 'string' ? expandHome(raw.trim()) : ''
    if (!path) return null
    const result = await this.importPath(path)
    await this.host.settings.set?.(LEGACY_SETTING, '').catch((error: Error) => this.host.log(`theme package setting not cleared: ${error.message}`))
    return result
  }

  /** Imports the zip at an absolute path (the 0.6.0 setting's migration and tools/check-theme.mjs). */
  importPath(path: string): Promise<ThemeImportResult> {
    return this.run(path ? basename(path) : '', async () => {
      if (!path) throw new ZipError('no theme package given')
      if (!isAbsolute(path) || !/\.zip$/i.test(path)) throw new ZipError('the theme package must be an absolute path to a .zip file')
      const info = await stat(path)
      if (!info.isFile()) throw new ZipError('not a file')
      if (info.size > ZIP_LIMITS.zipBytes) throw new ZipError(`larger than ${ZIP_LIMITS.zipBytes / 1024} KiB`)
      return this.store(basename(path), await readFile(path))
    })
  }

  /** Imports a zip's bytes, as the panel's file picker read them; `name` is the file's name only. */
  importBytes(name: string, bytes: Buffer): Promise<ThemeImportResult> {
    const source = basename(String(name ?? '').replace(/\\/g, '/')).slice(0, 120)
    return this.run(source, async () => {
      if (!/\.zip$/i.test(source)) throw new ZipError('pick a .zip file (a TRAM theme package)')
      if (bytes.length > ZIP_LIMITS.zipBytes) throw new ZipError(`larger than ${ZIP_LIMITS.zipBytes / 1024} KiB`)
      return this.store(source, bytes)
    })
  }

  /** Runs one import; the result is posted to the panels, stored and logged. */
  private async run(source: string, work: () => Promise<{ id: string; message: string; warnings: string[] }>): Promise<ThemeImportResult> {
    const at = new Date().toISOString()
    let result: ThemeImportResult
    try {
      result = { ok: true, at, source, ...(await work()) }
    } catch (error) {
      const known = error instanceof ZipError || (error as NodeJS.ErrnoException).code !== undefined
      result = { ok: false, at, source, message: known ? (error as Error).message : `unexpected: ${String(error)}`, warnings: [] }
    }
    await this.host.storage.set(STATUS_KEY, result).catch(() => {})
    this.host.log(result.ok
      ? `theme package ${result.source}: imported ${result.id}${result.warnings.length ? ` with ${result.warnings.length} warning(s): ${result.warnings.slice(0, 3).join('; ')}` : ''}`
      : `theme package ${result.source || '(none)'}: refused, current theme kept (${result.message})`)
    this.host.post(result)
    return result
  }

  /** Checks the zip and keeps its theme next to the others (an import with the same id replaces it). */
  private async store(source: string, bytes: Buffer): Promise<{ id: string; message: string; warnings: string[] }> {
    const { doc, warnings } = themeFromZip(bytes)
    const list = (await readThemes(this.host.storage)).filter((t) => t.id !== doc.id)
    if (list.length >= MAX_THEMES) throw new ZipError(`already ${MAX_THEMES} imported themes: remove one first`)
    const entry: ImportedTheme = { id: doc.id, name: doc.name.trim(), version: doc.version, importedAt: new Date().toISOString(), source, doc, warnings }
    await this.host.storage.set(THEMES_KEY, { list: [...list, entry] })
    return { id: doc.id, message: `${doc.name} ${doc.version} imported`, warnings }
  }

  /** Removes an imported theme; the panel falls back to the default if it was in use. */
  async remove(id: string): Promise<{ ok: true }> {
    const list = await readThemes(this.host.storage)
    await this.host.storage.set(THEMES_KEY, { list: list.filter((t) => t.id !== id) })
    this.host.log(`theme ${id}: removed`)
    return { ok: true }
  }
}
