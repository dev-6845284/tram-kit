// Builds an importable theme package (.zip) from a theme source folder: theme.json plus the .svg
// files it names. Every drawing goes through the panel's own checks first (theme-format.js and
// the SVG sanitiser), so a package that builds is one the panel accepts without dropping anything.
// Optional variants (a folder's alt/variants.json) swap colours and drawings and get their own id.
// Usage: node tools/build-theme-zip.mjs themes/christmas [--out christmas.zip] [--variant red-blocked]...
// No dependencies: a small zip writer on node:zlib (deflate), like the worker's reader expects.
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { basename, join, posix, resolve } from 'node:path'
import { crc32, deflateRawSync } from 'node:zlib'
import { pathToFileURL } from 'node:url'
import { validateTheme } from '../panel/tram/theme-format.js'
import { sanitizeSvg, LIMITS } from '../panel/tram/svg-sanitize.js'
import { TOKENS } from '../panel/tram/theme-format.js'

/** A file's text; a missing or unreadable file is a plain one-line error. */
function readText(file) {
  try {
    return readFileSync(file, 'utf8')
  } catch (error) {
    throw new Error(error.code === 'ENOENT' ? `${file}: no such file` : `${file}: ${error.code ?? error.message}`)
  }
}

function readJson(file) {
  const text = readText(file)
  try {
    return JSON.parse(text)
  } catch (error) {
    throw new Error(`${file}: not valid JSON (${error.message})`)
  }
}

function args(argv) {
  const out = { dir: '', zip: '', variants: [] }
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--out') out.zip = argv[++i]
    else if (argv[i] === '--variant') out.variants.push(argv[++i])
    else out.dir = argv[i]
  }
  if (!out.dir) throw new Error('usage: build-theme-zip.mjs <theme folder> [--out x.zip] [--variant name]...')
  return out
}

/** Every art entry of theme.json: [where, entry] with entry.file or entry.svg. */
function artEntries(doc) {
  const out = []
  for (const [key, entry] of Object.entries(doc.art?.nodes ?? {})) {
    out.push([`art.nodes.${key}`, entry])
    for (const [stage, v] of Object.entries(entry.states ?? {})) out.push([`art.nodes.${key}.states.${stage}`, v])
  }
  return out
}

/** theme.json with the named variants applied (colours merged, drawings swapped, id and name suffixed). */
function applyVariants(doc, dir, names) {
  if (!names.length) return doc
  const file = join(dir, 'alt', 'variants.json')
  const all = existsSync(file) ? readJson(file) : {}
  for (const name of names) {
    const v = all[name]
    if (!v) throw new Error(`no variant "${name}" in ${file}`)
    for (const mode of ['dark', 'light']) doc.colors[mode] = { ...doc.colors[mode], ...(v.colors?.[mode] ?? {}) }
    for (const [key, states] of Object.entries(v.art ?? {})) {
      const entry = doc.art?.nodes?.[key]
      if (!entry) throw new Error(`variant "${name}": theme.json has no art.nodes.${key}`)
      for (const [stage, svgFile] of Object.entries(states)) {
        if (stage === 'default') entry.file = svgFile
        else (entry.states ??= {})[stage] = { file: svgFile }
      }
    }
  }
  doc.id = `${doc.id}-${names.join('-')}`.slice(0, 40)
  doc.name = `${doc.name} (${names.join(', ')})`.slice(0, 60)
  return doc
}

/** Strokes thinner than the 12 px rule (2 units in a 24-unit drawing), ignoring scaled groups' maths. */
function thinStrokes(svg) {
  return [...svg.matchAll(/stroke-width="([\d.]+)"/g)].map((m) => Number(m[1])).filter((w) => w < 2)
}

/** Checks every drawing and the whole theme; returns the files to pack and a report. */
function check(doc, dir) {
  const files = new Map()
  const report = []
  for (const [where, entry] of artEntries(doc)) {
    if (!entry.file) continue
    if (typeof entry.file !== 'string' || !/\.svg$/i.test(entry.file)) throw new Error(`${where}: file must be an .svg path`)
    const text = readText(join(dir, entry.file))
    const clean = sanitizeSvg(text, TOKENS)
    if (clean.error) throw new Error(`${where} (${entry.file}): refused by the sanitiser: ${clean.error}`)
    if (clean.warnings.length) throw new Error(`${where} (${entry.file}): ${clean.warnings.join('; ')}`)
    const elements = (clean.svg.match(/<[a-zA-Z]/g) ?? []).length
    const bytes = Buffer.byteLength(text)
    if (!files.has(entry.file)) {
      const thin = thinStrokes(text)
      report.push(`${entry.file.padEnd(28)} ${String(bytes).padStart(5)} B (≤ ${LIMITS.svgBytes}), ${String(elements).padStart(3)} elements (≤ ${LIMITS.elements})${thin.length ? `, detail strokes < 2: ${thin.join(' ')}` : ''}`)
    }
    files.set(entry.file, text)
  }
  const inlined = JSON.parse(JSON.stringify(doc))
  for (const [, entry] of artEntries(inlined)) if (entry.file) { entry.svg = files.get(entry.file); delete entry.file }
  const { errors, warnings } = validateTheme(inlined)
  if (errors.length || warnings.length) throw new Error(`theme.json: ${[...errors, ...warnings].join('; ')}`)
  return { files, report }
}

function zipEntry(name, text, offset) {
  const data = Buffer.from(text)
  const packed = deflateRawSync(data, { level: 9 })
  const crc = crc32(data)
  const nameBuf = Buffer.from(name)
  const local = Buffer.alloc(30)
  local.writeUInt32LE(0x04034b50, 0)
  local.writeUInt16LE(20, 4)
  local.writeUInt16LE(8, 8)
  local.writeUInt32LE(crc, 14)
  local.writeUInt32LE(packed.length, 18)
  local.writeUInt32LE(data.length, 22)
  local.writeUInt16LE(nameBuf.length, 26)
  const central = Buffer.alloc(46)
  central.writeUInt32LE(0x02014b50, 0)
  central.writeUInt16LE((3 << 8) | 20, 4)
  central.writeUInt16LE(20, 6)
  central.writeUInt16LE(8, 10)
  central.writeUInt32LE(crc, 16)
  central.writeUInt32LE(packed.length, 20)
  central.writeUInt32LE(data.length, 24)
  central.writeUInt16LE(nameBuf.length, 28)
  central.writeUInt32LE((0o100644 << 16) >>> 0, 38)
  central.writeUInt32LE(offset, 42)
  return { local: Buffer.concat([local, nameBuf, packed]), central: Buffer.concat([central, nameBuf]) }
}

/** A deflate zip of `entries` ([name, text]); names are relative, forward-slash paths. */
export function makeZip(entries) {
  const locals = []
  const centrals = []
  let offset = 0
  for (const [name, text] of entries) {
    const e = zipEntry(name, text, offset)
    locals.push(e.local)
    centrals.push(e.central)
    offset += e.local.length
  }
  const cd = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(cd.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, cd, end])
}

function main(argv) {
  const opt = args(argv)
  const dir = resolve(opt.dir)
  const doc = readJson(join(dir, 'theme.json'))
  if (doc === null || typeof doc !== 'object' || Array.isArray(doc)) throw new Error(`${join(dir, 'theme.json')}: not a JSON object`)
  applyVariants(doc, dir, opt.variants)
  const { files, report } = check(doc, dir)
  const entries = [['theme.json', `${JSON.stringify(doc, null, 2)}\n`], ...[...files].map(([f, t]) => [posix.normalize(f), t])]
  const zip = makeZip(entries)
  const out = resolve(opt.zip || `${doc.id}.zip`)
  writeFileSync(out, zip)
  console.log(report.join('\n'))
  console.log(`${basename(out)}: ${doc.id} ${doc.version}, ${files.size} drawings, ${zip.length} bytes → ${out}`)
}

/** Runs the command; any failure is one line on stderr (no stack trace) and exit code 1. */
export function run(argv, log = console) {
  try {
    main(argv)
    return 0
  } catch (error) {
    log.error(`build-theme-zip: ${String(error?.message ?? error).split('\n')[0]}`)
    return 1
  }
}

// Run only as a command, so tools/check-theme.mjs can import makeZip.
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) process.exitCode = run(process.argv.slice(2))
