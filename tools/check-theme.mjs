// Checks a theme package the way TRAM Kit will import it, without Orca: the worker's own importer
// (src/worker/theme-import.ts with the zip reader, bundled on the fly with esbuild) reads the zip,
// then the panel's own checks (theme-packages.js → theme-format.js + svg-sanitize.js) run on what it
// stored. Prints what the theme drawer would list as dropped or ignored, the log lines, which art
// each node kind and state gets, and hints for the 12 px drawing rules (hints are not errors).
// Usage: node tools/check-theme.mjs <theme.zip | theme folder> [--seed harness-seed.js] [--json]
// A folder is packed like tools/build-theme-zip.mjs packs it (theme.json + the .svg files it names).
// Exit code: 0 clean, 1 refused, 2 imported with dropped or ignored entries.
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, posix, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { makeZip } from './build-theme-zip.mjs'
import { ART_KEYS, STAGE_IDS } from '../panel/tram/theme-format.js'
import { artSource } from '../panel/tram/art.js'
import { IMPORTED_KEY, loadPackages, packageLogLine, STATUS_KEY } from '../panel/tram/theme-packages.js'
import { contrast, edgeLook } from '../panel/tram/style.js'
import { resolveTheme } from '../panel/tram/themes.js'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const STAGE_SHORT = { new: 'new', defined: 'def', progress: 'prog', blocked: 'blk', done: 'done', canceled: 'canc', archived: 'arch' }
/** The states each art key can be in (panel/tram/stages.js); the grid shows the others as blank. */
const MEMORY = ['defined', 'canceled', 'archived']
const AGENT = ['new', 'progress', 'blocked', 'done', 'archived']
const CONTAINER = ['new', 'defined', 'progress', 'done', 'archived']
const REACHABLE = {
  realm: MEMORY, core: MEMORY, trunk: MEMORY, branch: MEMORY, fact: MEMORY, summary: MEMORY, tsummary: MEMORY,
  project: CONTAINER, wave: CONTAINER, session: AGENT, sub: AGENT
}
/** Orca's backgrounds the theme's colours are drawn on (the harness uses the same). */
const BACKGROUND = { dark: '#1e1e1e', light: '#ffffff' }
/** A sample edge of each edge kind, to read its built-in width (style.js edgeLook). */
const SAMPLE_EDGE = { work: { type: 'task' }, dependencies: { type: 'dependencies' }, supersedes: { type: 'supersedes' }, agent: { agentLoose: true }, tree: { tree: true }, link: {} }

/** The worker's ThemeImporter, bundled from src/worker with esbuild (build/deps.mjs install). */
export async function loadImporter() {
  const { depsRequire } = await import(pathToFileURL(join(root, 'build/deps.mjs')).href)
  const esbuild = depsRequire()('esbuild')
  const out = await esbuild.build({
    entryPoints: [join(root, 'src/worker/theme-import.ts')], bundle: true, write: false,
    platform: 'node', format: 'esm', target: 'node20', logLevel: 'silent'
  })
  const code = Buffer.from(out.outputFiles[0].contents).toString('base64')
  return (await import(`data:text/javascript;base64,${code}`)).ThemeImporter
}

/** [name, text] entries of a theme folder: theme.json and the .svg files its art names (as found). */
export function folderEntries(dir) {
  const text = readFileSync(join(dir, 'theme.json'), 'utf8')
  const entries = [['theme.json', text]]
  let doc = null
  try { doc = JSON.parse(text) } catch { return entries } // the import reports the JSON error
  const files = new Set()
  for (const entry of Object.values(doc?.art?.nodes ?? {})) {
    if (typeof entry?.file === 'string') files.add(entry.file)
    for (const v of Object.values(entry?.states ?? {})) if (typeof v?.file === 'string') files.add(v.file)
  }
  for (const file of files) {
    const name = posix.normalize(file)
    if (existsSync(join(dir, name)) && statSync(join(dir, name)).isFile()) entries.push([name, readFileSync(join(dir, name))])
  }
  return entries
}

/** A storage like Orca's plugin storage: values come back as JSON copies. */
function memoryStorage() {
  const map = new Map()
  return {
    map,
    get: async (key) => (map.has(key) ? JSON.parse(map.get(key)) : null),
    set: async (key, value) => void map.set(key, JSON.stringify(value))
  }
}

/**
 * Which drawing each art key gets per stage: S its own state drawing, K the kind's drawing, s / k
 * the same borrowed from task (subtask) or session (sub), · the built-in look.
 */
export function coverage(theme) {
  const cell = (key, stage) => {
    const src = artSource(theme, key, stage)
    if (!src) return '·'
    const letter = src.state ? 'S' : 'K'
    return src.from === key ? letter : letter.toLowerCase()
  }
  return ART_KEYS.map((key) => {
    const can = REACHABLE[key] ?? STAGE_IDS
    return { key, cells: STAGE_IDS.map((stage) => (!can.includes(stage) ? '' : cell(key, stage))) }
  })
}

const distinct = (values) => new Set(values.filter((v) => v !== 'none' && v !== 'transparent'))

/** 12 px drawing hints for one sanitised drawing (strokes and features scaled to a 24-unit box). */
function drawingHints(where, svg, mode) {
  const out = []
  const width = Number(/viewBox="[-\d.]+ [-\d.]+ ([\d.]+)/.exec(svg)?.[1] ?? 24)
  const scale = 24 / width
  const thin = [...svg.matchAll(/stroke-width="([\d.]+)/g)].map((m) => Number(m[1])).filter((w) => w > 0 && w * scale < 2)
  if (thin.length) out.push(`${where}: strokes under 2 units of 24 (${[...new Set(thin)].join(', ')}) blur at 12 px`)
  const fills = distinct([...svg.matchAll(/ fill="([^"]+)"/g)].map((m) => m[1]))
  if (fills.size > 4) out.push(`${where}: ${fills.size} fill colours; at 12 px keep to 3 fills plus an outline`)
  if (mode === 'glyph' && / fill="@state"/.test(svg)) out.push(`${where}: glyph mode draws on a shape already filled with @state, so @state fills vanish (use @paper)`)
  return out
}

/** Colours under 3:1 on Orca's background, and dashes on lines too thin to show them. */
function colorHints(theme) {
  const out = []
  for (const [mode, map] of Object.entries(theme.colors)) {
    for (const [key, hex] of Object.entries(map)) {
      const ratio = contrast(hex, BACKGROUND[mode])
      if (ratio < 3) out.push(`colors.${mode}.${key}: ${hex} has ${ratio.toFixed(1)}:1 contrast on ${BACKGROUND[mode]} (keep ≥ 3:1)`)
    }
  }
  const palette = resolveTheme('dark', '#e6e6e6', BACKGROUND.dark)
  for (const [kind, look] of Object.entries(theme.edges)) {
    const width = look.width ?? edgeLook(SAMPLE_EDGE[kind], palette).size
    if (look.dash && look.gap && width < 1.5) out.push(`edges.${kind}: dashes on a ${width} px line hardly show (width ≥ 1.5)`)
  }
  return out
}

/** Hints for the whole theme: colours, edges, per drawing, and kinds whose state cannot be told apart. */
export function hints(theme) {
  const out = colorHints(theme)
  for (const [key, entry] of Object.entries(theme?.art?.nodes ?? {})) {
    if (entry.svg) out.push(...drawingHints(`art.nodes.${key}`, entry.svg, theme.art.mode))
    for (const [stage, svg] of Object.entries(entry.states)) out.push(...drawingHints(`art.nodes.${key}.states.${stage}`, svg, theme.art.mode))
    if (entry.svg && !Object.keys(entry.states).length && !entry.svg.includes('@state') && theme.art.mode === 'full') {
      out.push(`art.nodes.${key}: one drawing with no @state and no per-state drawings: every state looks the same`)
    }
  }
  return out
}

/**
 * Imports the zip at `zipPath` with `ThemeImporter` (the worker's) into a memory storage, then reads
 * it back with the panel's loadPackages. Returns everything the drawer and the logs would show.
 */
export async function checkZip(zipPath, ThemeImporter) {
  const storage = memoryStorage()
  const logs = []
  const host = { storage, settings: { get: async () => ({}) }, post() {}, log: (m) => logs.push(m) }
  const status = await new ThemeImporter(host).importPath(zipPath)
  const pkg = status.ok ? (await loadPackages(storage)).find((p) => p.pkgId === status.id) ?? null : null
  const stored = status.ok ? (await storage.get(IMPORTED_KEY)).list.find((t) => t.id === status.id) : null
  return {
    status, workerLog: logs[0] ?? '', pkg, panelLog: pkg ? packageLogLine(pkg) : null,
    problems: pkg ? [...pkg.errors, ...pkg.warnings] : [], coverage: pkg?.theme ? coverage(pkg.theme) : [],
    hints: pkg?.theme ? hints(pkg.theme) : [], stored, storedStatus: await storage.get(STATUS_KEY)
  }
}

/** .svg files at the top of `dir` that theme.json does not name (a folder check packs only named ones). */
function unpacked(dir, entries) {
  const named = new Set(entries.map(([name]) => name))
  return readdirSync(dir).filter((f) => /\.svg$/i.test(f) && !named.has(f))
}

/** Checks a .zip or a theme folder (packed into a temporary zip named after the folder first). */
export async function checkPath(path, ThemeImporter) {
  const full = resolve(path)
  if (!statSync(full).isDirectory()) return checkZip(full, ThemeImporter)
  const dir = mkdtempSync(join(tmpdir(), 'tram-theme-'))
  try {
    const zip = join(dir, `${basename(full)}.zip`)
    const entries = folderEntries(full)
    writeFileSync(zip, makeZip(entries))
    return { ...(await checkZip(zip, ThemeImporter)), unpacked: unpacked(full, entries) }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** 0 clean, 1 refused (by the worker or the panel), 2 imported with problems. */
export function exitCode(report) {
  if (!report.status.ok || !report.pkg?.theme) return 1
  return report.problems.length ? 2 : 0
}

/** One line naming the colours, edges, marks, label and size the theme sets (after the checks). */
function summary(theme) {
  const colors = ['dark', 'light'].map((m) => `${m} ${Object.keys(theme.colors[m]).join(' ') || 'none'}`).join('; ')
  const edges = Object.keys(theme.edges).join(' ') || 'none'
  const marks = `working ${theme.marks.working.style}${theme.marks.working.color ? ` ${theme.marks.working.color}` : ''}${theme.marks.snow ? ', snow' : ''}`
  return `colours ${colors} · edges ${edges} · ${marks} · label ${theme.label ?? 'built-in'} · nodeSize ${theme.nodeSize}`
}

/** The report as text lines. */
export function formatReport(report) {
  const { status, pkg } = report
  const lines = [`worker log: ${report.workerLog}`]
  if (!status.ok) return [...lines, `REFUSED by the import: ${status.message}`]
  if (!pkg?.theme) return [...lines, `panel log: ${report.panelLog}`, `REFUSED by the panel: ${pkg?.errors.join('; ')}`]
  lines.push(`theme: ${pkg.name} ${pkg.version} (id ${pkg.pkgId}, art mode ${pkg.theme.art.mode})`)
  lines.push(report.problems.length ? `drawer: ${report.problems.length} entries dropped or ignored:` : 'drawer: nothing dropped or ignored')
  for (const p of report.problems) lines.push(`  - ${p}`)
  if (report.panelLog) lines.push(`panel log: ${report.panelLog}`)
  if (report.unpacked?.length) lines.push(`not packed (theme.json does not name them): ${report.unpacked.join(', ')}`)
  lines.push(`kept: ${summary(pkg.theme)}`)
  lines.push('art per state (S own drawing, K the kind\'s drawing, s/k borrowed from task or session, · built-in look; blank: the kind never has that state):')
  lines.push(`  ${''.padEnd(9)}${STAGE_IDS.map((s) => STAGE_SHORT[s].padStart(5)).join('')}`)
  for (const row of report.coverage) lines.push(`  ${row.key.padEnd(9)}${row.cells.map((c) => c.padStart(5)).join('')}`)
  if (report.hints.length) lines.push('hints (12 px rules, not errors):', ...report.hints.map((h) => `  - ${h}`))
  return lines
}

/** A console snippet that puts the checked package into the browser harness (it has no worker). */
export function harnessSeed(report) {
  const pkg = JSON.stringify(report.stored)
  const status = JSON.stringify(report.storedStatus)
  return `// Paste into the harness page's console (tools/serve-harness.mjs); it reloads the page.
(() => {
  const pkg = ${pkg}
  const saved = JSON.parse(localStorage.getItem('tram:${IMPORTED_KEY}') ?? '{"list":[]}')
  saved.list = [...saved.list.filter((t) => t.id !== pkg.id), pkg]
  localStorage.setItem('tram:${IMPORTED_KEY}', JSON.stringify(saved))
  localStorage.setItem('tram:${STATUS_KEY}', JSON.stringify(${status}))
  const themes = JSON.parse(localStorage.getItem('tram:themes') ?? '{"list":[]}')
  localStorage.setItem('tram:themes', JSON.stringify({ ...themes, current: 'pkg:' + pkg.id }))
  location.reload()
})()
`
}

async function main(argv) {
  const opt = { path: '', seed: '', json: false }
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--seed') opt.seed = argv[++i]
    else if (argv[i] === '--json') opt.json = true
    else opt.path = argv[i]
  }
  if (!opt.path) throw new Error('usage: check-theme.mjs <theme.zip | theme folder> [--seed harness-seed.js] [--json]')
  const report = await checkPath(opt.path, await loadImporter())
  if (opt.json) console.log(JSON.stringify({ ...report, stored: undefined, pkg: undefined, exit: exitCode(report) }, null, 2))
  else console.log(formatReport(report).join('\n'))
  if (opt.seed && report.stored) {
    writeFileSync(resolve(opt.seed), harnessSeed(report))
    if (!opt.json) console.log(`harness seed: ${resolve(opt.seed)}`)
  }
  process.exitCode = exitCode(report)
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
}
