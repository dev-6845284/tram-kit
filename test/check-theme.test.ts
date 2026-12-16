// tools/check-theme.mjs: the theme checker runs the worker's real importer and the panel's real
// checks. Here the importer comes straight from src/worker (the command bundles it with esbuild).
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, assert, test } from 'orca/testing'
import { ThemeImporter } from '../src/worker/theme-import'
// @ts-expect-error plain JS module without type declarations
import { checkPath, exitCode, formatReport, harnessSeed } from '../tools/check-theme.mjs'
// @ts-expect-error plain JS module without type declarations
import { makeZip, run as buildZip } from '../tools/build-theme-zip.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const TINY = join(here, 'fixtures/themes/tiny')
const SVG = (inner: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${inner}</svg>`
const dirs: string[] = []
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }) })

/** A theme folder in a temp dir: theme.json from `doc` plus the given files. */
function folder(doc: unknown, files: Record<string, string> = {}): string {
  const dir = mkdtempSync(join(tmpdir(), 'tram-check-'))
  dirs.push(dir)
  writeFileSync(join(dir, 'theme.json'), typeof doc === 'string' ? doc : JSON.stringify(doc))
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true })
    writeFileSync(join(dir, name), text)
  }
  return dir
}
const head = { format: 'tram.theme/1', id: 'probe', name: 'Probe', version: '1.0.0' }

test('check-theme: the tiny theme folder imports clean, with its art per state', async () => {
  const report = await checkPath(TINY, ThemeImporter)
  assert.equal(exitCode(report), 0)
  assert.deepEqual(report.problems, [])
  assert.match(report.workerLog, /^theme package tiny\.zip: imported tiny$/)
  const task = report.coverage.find((r: { key: string }) => r.key === 'task')
  assert.deepEqual(task.cells, ['K', 'K', 'K', 'K', 'S', 'K', 'K'])
  // A subtask borrows task art, a sub-agent the main agent's.
  assert.deepEqual(report.coverage.find((r: { key: string }) => r.key === 'subtask').cells, ['k', 'k', 'k', 'k', 's', 'k', 'k'])
  assert.deepEqual(report.coverage.find((r: { key: string }) => r.key === 'sub').cells.filter(Boolean), ['k', 'k', 'k', 'k', 'k'])
  // A realm is never new: its cell is blank; defined falls back to the built-in look.
  assert.deepEqual(report.coverage.find((r: { key: string }) => r.key === 'realm').cells.slice(0, 2), ['', '·'])
  const text = formatReport(report).join('\n')
  assert.match(text, /drawer: nothing dropped or ignored/)
  assert.match(text, /kept: colours dark done; light done · edges work · working sparkle · label @ink · nodeSize 1\.2/)
  assert.deepEqual(report.hints, [])
})

test('check-theme: a zip is checked as the worker reads it', async () => {
  const dir = folder(head)
  const zip = join(dir, 'probe.zip')
  writeFileSync(zip, makeZip([['probe/theme.json', JSON.stringify(head)], ['probe/notes.txt', 'x']]))
  const report = await checkPath(zip, ThemeImporter)
  assert.equal(exitCode(report), 2)
  assert.deepEqual(report.problems, ['probe/notes.txt: ignored (only theme.json and .svg files are read)'])
})

test('check-theme: lists every dropped entry the drawer shows, and 12 px hints', async () => {
  const doc = {
    ...head, extra: 1,
    art: { mode: 'glyph', nodes: {
      task: { file: 'task.svg', states: { done: { file: 'missing.svg' }, later: { file: 'task.svg' } } },
      fact: { svg: SVG('<foreignObject/>') },
      wave: { file: 'thin.svg' }
    } }
  }
  const report = await checkPath(folder(doc, {
    'task.svg': SVG('<rect x="3" y="3" width="18" height="18" fill="@state"/>'),
    'thin.svg': SVG('<path d="M2 2L22 22" stroke="@paper" stroke-width="1"/>')
  }), ThemeImporter)
  assert.equal(exitCode(report), 2)
  const text = report.problems.join('\n')
  assert.match(text, /art\.nodes\.task\.states\.done: file "missing\.svg" is not an \.svg in the zip/)
  assert.match(text, /art\.nodes\.fact dropped \(foreignObject\)/)
  assert.match(text, /art\.nodes\.task\.states\.later: unknown state/)
  assert.match(text, /extra: unknown key, ignored/)
  assert.match(report.panelLog, /^theme probe: \d+ problem\(s\): /)
  const hints = report.hints.join('\n')
  assert.match(hints, /art\.nodes\.task: glyph mode .* @state fills vanish/)
  assert.match(hints, /art\.nodes\.wave: strokes under 2 units of 24 \(1\)/)
})

test('check-theme: hints for low contrast, thin dashed lines, and svg files left out of a folder', async () => {
  const doc = { ...head, colors: { dark: { done: '#222222' }, light: { done: '#15803d' } }, edges: { tree: { dash: 3, gap: 2 }, work: { dash: 3, gap: 2 } } }
  const report = await checkPath(folder(doc, { 'spare.svg': SVG('<circle cx="12" cy="12" r="9"/>') }), ThemeImporter)
  assert.equal(exitCode(report), 0)
  assert.deepEqual(report.unpacked, ['spare.svg'])
  const hints = report.hints.join('\n')
  assert.match(hints, /colors\.dark\.done: #222222 has 1\.\d:1 contrast on #1e1e1e/)
  assert.doesNotMatch(hints, /colors\.light/)
  assert.match(hints, /edges\.tree: dashes on a 0\.9 px line/)
  assert.doesNotMatch(hints, /edges\.work/) // the work line is 2.2 px wide by default
  assert.match(formatReport(report).join('\n'), /not packed \(theme\.json does not name them\): spare\.svg/)
})

test('check-theme: refusals by the import and by the panel exit 1', async () => {
  const newer = await checkPath(folder({ ...head, format: 'tram.theme/2' }), ThemeImporter)
  assert.equal(exitCode(newer), 1)
  assert.match(formatReport(newer).join('\n'), /REFUSED by the import: theme\.json: format tram\.theme\/2 is newer/)
  const badJson = await checkPath(folder('{ "format": '), ThemeImporter)
  assert.match(badJson.status.message, /not valid JSON/)
  const badVersion = await checkPath(folder({ ...head, version: 'one' }), ThemeImporter)
  assert.equal(badVersion.status.ok, false) // refused at import now, with the panel's own message
  assert.equal(exitCode(badVersion), 1)
  assert.match(formatReport(badVersion).join('\n'), /REFUSED by the import: theme\.json: version: like 1\.0\.0/)
})

test('check-theme: the harness seed stores the package as the worker would and selects it', async () => {
  const report = await checkPath(TINY, ThemeImporter)
  const seed = harnessSeed(report)
  assert.match(seed, /localStorage\.setItem\('tram:themes\.imported'/)
  assert.match(seed, /current: 'pkg:' \+ pkg\.id/)
  const stored = JSON.parse(/const pkg = (.*)\n/.exec(seed)![1])
  assert.equal(stored.id, 'tiny')
  assert.equal(typeof stored.doc.art.nodes.task.svg, 'string')
  assert.ok(readFileSync(join(TINY, 'task.svg'), 'utf8').includes(stored.doc.art.nodes.task.svg.slice(0, 40)))
})

test('build-theme-zip: a failure is one clean line and a non-zero exit, never a stack trace', () => {
  const lines: string[] = []
  const log = { error: (m: string) => lines.push(m) }
  const missing = join(tmpdir(), 'tram-no-such-theme-folder')
  assert.equal(buildZip([missing], log), 1)
  assert.equal(buildZip([folder('{ nope')], log), 1)
  assert.equal(buildZip([folder({ ...head, art: { nodes: { task: { file: 'task.svg' } } } }, { 'task.svg': SVG('<script/>') })], log), 1)
  assert.equal(buildZip([folder({ ...head, version: 'one' })], log), 1)
  assert.equal(buildZip([], log), 1)
  assert.equal(lines.length, 5)
  assert.match(lines[0], /^build-theme-zip: .*theme\.json: no such file$/)
  assert.match(lines[1], /^build-theme-zip: .*theme\.json: not valid JSON \(/)
  assert.match(lines[2], /^build-theme-zip: art\.nodes\.task \(task\.svg\): refused by the sanitiser/)
  assert.match(lines[3], /^build-theme-zip: theme\.json: version: like 1\.0\.0$/)
  assert.match(lines[4], /^build-theme-zip: usage:/)
  for (const line of lines) assert.equal(line.includes('\n'), false)
  const cli = spawnSync(process.execPath, [join(here, '../tools/build-theme-zip.mjs'), missing], { encoding: 'utf8' })
  assert.equal(cli.status, 1)
  assert.equal(cli.stdout, '')
  assert.match(cli.stderr, /^build-theme-zip: [^\n]*no such file\n$/)
})
