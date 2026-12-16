// Theme packages: the zip reader's refusals and caps, theme.json's file references, and the
// importer's storage, log line and fallback. Zips are built here from the synthetic tiny theme.
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateRawSync } from 'node:zlib'
import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './index'
import type { ImportedTheme, ThemeImportResult } from '../protocol'
import { MAX_THEMES, STATUS_KEY, themeFromZip, ThemeImporter, THEMES_KEY } from './theme-import'
import { PART_CHARS, ThemeUploads } from './theme-upload'
import { crc32, readZip, safeName, ZIP_LIMITS, ZipError } from './zip'

const here = dirname(fileURLToPath(import.meta.url))
const TINY = join(here, '../../test/fixtures/themes/tiny')

type Entry = { name: string; data: Buffer | string; store?: boolean; mode?: number; flags?: number; size?: number }

/** A minimal zip writer (local headers, central directory, end record) for the tests. */
function makeZip(entries: Entry[]): Buffer {
  const locals: Buffer[] = []
  const centrals: Buffer[] = []
  let offset = 0
  for (const e of entries) {
    const data = Buffer.from(e.data)
    const packed = e.store ? data : deflateRawSync(data)
    const name = Buffer.from(e.name)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(e.flags ?? 0, 6)
    local.writeUInt16LE(e.store ? 0 : 8, 8)
    local.writeUInt32LE(crc32(data), 14)
    local.writeUInt32LE(packed.length, 18)
    local.writeUInt32LE(e.size ?? data.length, 22)
    local.writeUInt16LE(name.length, 26)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE((3 << 8) | 20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(e.flags ?? 0, 8)
    central.writeUInt16LE(e.store ? 0 : 8, 10)
    central.writeUInt32LE(crc32(data), 16)
    central.writeUInt32LE(packed.length, 20)
    central.writeUInt32LE(e.size ?? data.length, 24)
    central.writeUInt16LE(name.length, 28)
    central.writeUInt32LE(((e.mode ?? 0o100644) << 16) >>> 0, 38)
    central.writeUInt32LE(offset, 42)
    locals.push(local, name, packed)
    centrals.push(central, name)
    offset += 30 + name.length + packed.length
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

const tinyEntries = (prefix = ''): Entry[] => readdirSync(TINY).map((name) => ({ name: `${prefix}${name}`, data: readFileSync(join(TINY, name)) }))
const refused = (fn: () => unknown, pattern: RegExp) => assert.throws(fn, (e: unknown) => e instanceof ZipError && pattern.test((e as Error).message))

test('zip: reads deflated and stored entries, lists the rest as skipped', () => {
  const zip = makeZip([{ name: 'a.svg', data: '<svg/>' }, { name: 'b.svg', data: 'stored', store: true }, { name: 'notes.txt', data: 'x' }, { name: 'dir/', data: '' }])
  const { entries, skipped } = readZip(zip, (n) => n.endsWith('.svg'))
  assert.deepEqual(entries.map((e) => [e.name, e.data.toString()]), [['a.svg', '<svg/>'], ['b.svg', 'stored']])
  assert.deepEqual(skipped, ['notes.txt'])
})

test('zip: refuses unsafe paths, symlinks, encryption, nested archives and bombs', () => {
  for (const name of ['../evil.svg', '/abs.svg', 'C:/x.svg', 'a\\b.svg', 'a/./b.svg']) assert.equal(safeName(name), false, name)
  refused(() => readZip(makeZip([{ name: '../evil.svg', data: 'x' }]), () => true), /unsafe path/)
  refused(() => readZip(makeZip([{ name: 'link.svg', data: '/etc/passwd', mode: 0o120777 }]), () => true), /symlink/)
  refused(() => readZip(makeZip([{ name: 'a.svg', data: 'x', flags: 1 }]), () => true), /encrypted/)
  refused(() => readZip(makeZip([{ name: 'inner.zip', data: 'PK' }]), () => true), /nested archive/)
  refused(() => readZip(makeZip([{ name: 'inner.svg', data: Buffer.from([0x50, 0x4b, 3, 4, 0]) }]), () => true), /nested archive/)
  refused(() => readZip(makeZip([{ name: 'bomb.svg', data: Buffer.alloc(200_000) }]), () => true), /compresses more than/)
  refused(() => readZip(makeZip([{ name: 'a.svg', data: 'x' }, { name: 'a.svg', data: 'y' }]), () => true), /duplicate/)
  refused(() => readZip(Buffer.from('not a zip at all, just text padding the buffer'), () => true), /not a zip/)
})

test('zip: caps the file, the entry count, the declared total and the inflated size', () => {
  refused(() => readZip(Buffer.alloc(ZIP_LIMITS.zipBytes + 1), () => true), /larger than/)
  const many = Array.from({ length: ZIP_LIMITS.entries + 1 }, (_, i) => ({ name: `f${i}.svg`, data: 'x', store: true }))
  refused(() => readZip(makeZip(many), () => true), /more than 200 entries/)
  // ~4:1 compressible (four letters, pseudo-random): under 1 MiB zipped, over 2 MiB declared.
  let seed = 7
  const text = () => Buffer.from(Array.from({ length: 750_000 }, () => 'acgt'[(seed = (seed * 1103515245 + 12345) % 2 ** 31) >>> 16 & 3]).join(''))
  const big = [0, 1, 2].map((i) => ({ name: `big${i}.svg`, data: text() }))
  refused(() => readZip(makeZip(big), () => false), /MiB uncompressed/)
  // A header that understates the size: inflating stops at the declared size and is refused.
  refused(() => readZip(makeZip([{ name: 'liar.svg', data: 'x'.repeat(500), size: 10 }]), () => true), /declared size|compresses/)
})

test('package: theme.json with its SVG files inlined, at the root or in one folder', () => {
  for (const prefix of ['', 'tiny/']) {
    const { doc, warnings } = themeFromZip(makeZip([...tinyEntries(prefix), { name: `${prefix}readme.md`, data: 'hi' }]))
    const nodes = (doc.art as { nodes: Record<string, { svg?: string; file?: string; states?: Record<string, { svg?: string }> }> }).nodes
    assert.match(nodes.task.svg ?? '', /^<svg/)
    assert.match(nodes.task.states?.done.svg ?? '', /@paper/)
    assert.equal(nodes.task.file, undefined)
    assert.match(nodes.fact.svg ?? '', /circle/)
    assert.deepEqual(warnings, [`${prefix}readme.md: ignored (only theme.json and .svg files are read)`])
  }
})

test('package: missing files, unused files, bad JSON and a newer format', () => {
  const json = JSON.parse(readFileSync(join(TINY, 'theme.json'), 'utf8'))
  json.art.nodes.wave = { file: 'nope.svg' }
  const { warnings } = themeFromZip(makeZip([...tinyEntries().filter((e) => e.name !== 'theme.json'), { name: 'theme.json', data: JSON.stringify(json) }, { name: 'extra.svg', data: '<svg/>' }]))
  assert.ok(warnings.some((w) => /art.nodes.wave: file "nope.svg"/.test(w)))
  assert.ok(warnings.some((w) => /extra.svg: not used/.test(w)))
  refused(() => themeFromZip(makeZip([{ name: 'theme.json', data: '{ nope' }])), /not valid JSON/)
  refused(() => themeFromZip(makeZip([{ name: 'theme.json', data: JSON.stringify({ ...json, format: 'tram.theme/2' }) }])), /newer/)
  refused(() => themeFromZip(makeZip([{ name: 'a.svg', data: '<svg/>' }])), /no theme.json/)
})

test('package: a version the panel would refuse is refused at import, with the panel\'s message', () => {
  const json = JSON.parse(readFileSync(join(TINY, 'theme.json'), 'utf8'))
  const zip = (version: unknown) => makeZip([...tinyEntries().filter((e) => e.name !== 'theme.json'), { name: 'theme.json', data: JSON.stringify({ ...json, version }) }])
  for (const bad of ['one', '1.0', 1, '1.0.0-' + 'x'.repeat(30)]) refused(() => themeFromZip(zip(bad)), /^theme\.json: version: like 1\.0\.0$/)
  for (const good of ['1.0.0', '2.10.3-beta.1', '0.2.0+build']) assert.equal(themeFromZip(zip(good)).doc.version, good)
})

let dir = ''
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true })
  dir = ''
})

function importer(settings: Record<string, unknown> = {}, data = new Map<string, unknown>()) {
  const logs: string[] = []
  const posts: ThemeImportResult[] = []
  const imp = new ThemeImporter({
    storage: { get: async (k) => data.get(k) ?? null, set: async (k, v) => { data.set(k, JSON.parse(JSON.stringify(v))) } },
    settings: { get: async () => settings, set: async (k, v) => { settings[k] = v } },
    post: (r) => posts.push(r),
    log: (m) => logs.push(m)
  })
  return { imp, data, logs, posts, settings }
}

const tinyTheme = (id: string, name: string) => tinyEntries().map((e) => e.name === 'theme.json'
  ? { ...e, data: JSON.stringify({ ...JSON.parse(String(e.data)), id, name }) }
  : e)

test('importer: picked bytes are stored next to the others, replaced by id, removed; one log line each', async () => {
  const { imp, data, logs, posts } = importer()
  const result = await imp.importBytes('tiny.zip', makeZip(tinyEntries()))
  assert.equal(result.ok, true)
  assert.equal(result.id, 'tiny')
  assert.equal(logs.length, 1)
  assert.match(logs[0], /theme package tiny.zip: imported tiny/)
  assert.equal(posts.length, 1)
  await imp.importBytes('C:\\Users\\me\\other.zip', makeZip(tinyTheme('other', 'Other theme')))
  await imp.importBytes('tiny.zip', makeZip(tinyEntries()))
  const list = (data.get(THEMES_KEY) as { list: ImportedTheme[] }).list
  assert.deepEqual(list.map((t) => [t.id, t.name, t.version, t.source]), [
    ['other', 'Other theme', '1.0.0', 'other.zip'], ['tiny', 'Tiny test theme', '1.0.0', 'tiny.zip']])
  await imp.remove('tiny')
  assert.deepEqual((data.get(THEMES_KEY) as { list: ImportedTheme[] }).list.map((t) => t.id), ['other'])
})

test('importer: a bad package is refused with one log line and keeps the stored themes', async () => {
  const kept = new Map<string, unknown>([[THEMES_KEY, { list: [{ id: 'old', name: 'Old', version: '1.0.0' }] }]])
  const { imp, data, logs } = importer({}, kept)
  const result = await imp.importBytes('bad.zip', makeZip([{ name: '../x.svg', data: 'x' }]))
  assert.equal(result.ok, false)
  assert.match(result.message, /unsafe path/)
  assert.deepEqual(logs, [`theme package bad.zip: refused, current theme kept (unsafe path "../x.svg")`])
  assert.equal((data.get(THEMES_KEY) as { list: unknown[] }).list.length, 1)
  assert.equal((data.get(STATUS_KEY) as ThemeImportResult).ok, false)
  assert.match((await imp.importBytes('tiny.txt', makeZip(tinyEntries()))).message, /pick a \.zip/)
  assert.match((await imp.importBytes('big.zip', Buffer.alloc(ZIP_LIMITS.zipBytes + 1))).message, /larger than 1024 KiB/)
  assert.match((await imp.importBytes('junk.zip', Buffer.from('not a zip'))).message, /not a zip/)
  dir = mkdtempSync(join(tmpdir(), 'tram-theme-'))
  for (const bad of ['', 'relative/x.zip', join(dir, 'missing.zip'), join(dir, 'theme.json')]) {
    const r = await importer().imp.importPath(bad)
    assert.equal(r.ok, false, bad)
  }
})

test('importer: the 0.6.0 themePackage setting is imported once at start and cleared; the count is capped', async () => {
  dir = mkdtempSync(join(tmpdir(), 'tram-theme-'))
  const path = join(dir, 'tiny.zip')
  writeFileSync(path, makeZip(tinyEntries()))
  const { imp, logs, settings, data } = importer({ themePackage: path })
  assert.equal((await imp.startup())?.id, 'tiny')
  assert.equal(settings.themePackage, '')
  assert.equal(await imp.startup(), null)
  assert.equal(logs.length, 1)
  assert.deepEqual((data.get(THEMES_KEY) as { list: ImportedTheme[] }).list.map((t) => t.id), ['tiny'])
  const gone = importer({ themePackage: join(dir, 'gone.zip') })
  assert.equal((await gone.imp.startup())?.ok, false)
  assert.equal(gone.settings.themePackage, '')
  const full = new Map<string, unknown>([[THEMES_KEY, { list: Array.from({ length: MAX_THEMES }, (_, i) => ({ id: `t${i}` })) }]])
  const r = await importer({}, full).imp.importBytes('tiny.zip', makeZip(tinyEntries()))
  assert.match(r.message, /already 16 imported themes/)
})

test('uploads: parts in any order make one import; bad, oversized or stray parts are refused', async () => {
  const { imp, data } = importer()
  const uploads = new ThemeUploads(imp)
  const b64 = makeZip(tinyEntries()).toString('base64')
  const half = Math.ceil(b64.length / 8) * 4
  const parts = [b64.slice(0, half), b64.slice(half)]
  assert.deepEqual(await uploads.add({ upload: 'u1', name: 'tiny.zip', part: 0, parts: 2, data: parts[0] }), { received: 1 })
  const done = await uploads.add({ upload: 'u1', name: 'tiny.zip', part: 1, parts: 2, data: parts[1] }) as ThemeImportResult
  assert.equal(done.ok, true)
  assert.deepEqual((data.get(THEMES_KEY) as { list: ImportedTheme[] }).list.map((t) => t.id), ['tiny'])
  await assert.rejects(uploads.add({ upload: 'u2', name: 'x.zip', part: 1, parts: 2, data: 'AAAA' }), /first part is missing/)
  await assert.rejects(uploads.add({ upload: 'u3', name: 'x.zip', part: 0, parts: 1, data: 'not base64!' }), /bad data/)
  await assert.rejects(uploads.add({ upload: 'u4', name: 'x.zip', part: 0, parts: 99, data: 'AAAA' }), /larger than/)
  await assert.rejects(uploads.add({ upload: 'u5', name: 'x.zip', part: 0, parts: 1, data: 'A'.repeat(PART_CHARS + 4) }), /bad data/)
})

test('worker: tram.themeAdd imports picked bytes into storage and posts tram.themes; tram.themeRemove removes', async () => {
  const w = await mountWorker(main, { host: mockHost({ settings: { tmPath: '/nonexistent/tm', vault: '/nonexistent' } }) })
  try {
    const data = makeZip(tinyEntries()).toString('base64')
    const result = await w.request('tram.themeAdd', { upload: 'w1', name: 'tiny.zip', part: 0, parts: 1, data }) as ThemeImportResult
    assert.equal(result.ok, true)
    const list = (w.host.data().storage[THEMES_KEY] as { list: ImportedTheme[] }).list
    assert.deepEqual(list.map((t) => t.id), ['tiny'])
    assert.ok(w.posts.some((p) => p.event === 'tram.themes'))
    await w.request('tram.themeRemove', { id: 'tiny' })
    assert.equal((w.host.data().storage[THEMES_KEY] as { list: ImportedTheme[] }).list.length, 0)
    assert.deepEqual(w.refusals, [])
  } finally {
    await w.deactivate()
  }
})

test('worker: a path left in the old themePackage setting is imported at start and the setting cleared', async () => {
  dir = mkdtempSync(join(tmpdir(), 'tram-theme-'))
  const path = join(dir, 'tiny.zip')
  writeFileSync(path, makeZip(tinyEntries()))
  const w = await mountWorker(main, { host: mockHost({ settings: { tmPath: '/nonexistent/tm', vault: '/nonexistent', themePackage: path } }) })
  try {
    for (let i = 0; i < 50 && !w.host.data().storage[THEMES_KEY]; i++) await new Promise((r) => setTimeout(r, 10))
    assert.deepEqual((w.host.data().storage[THEMES_KEY] as { list: ImportedTheme[] }).list.map((t) => t.id), ['tiny'])
    assert.equal(w.host.data().settings.themePackage, '')
  } finally {
    await w.deactivate()
  }
})
