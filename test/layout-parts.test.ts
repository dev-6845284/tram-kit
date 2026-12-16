// SAVED SETS v2: the graph layout (and every other panel value that grows) must survive a reload
// although Orca's panel bridge refuses a message over 64 KiB (`too_large`). The layout of ~1000
// notes is ~40 KB already; theme package uploads went in 256 KiB parts and failed the same way.
// The stand-in below refuses big messages like the bridge. Synthetic keys only.
import { assert, test } from 'orca/testing'
// @ts-expect-error plain JS module without type declarations
import { EXPANDED_KEY, LayoutStore, POSITIONS_KEY } from '../panel/tram/layout-store.js'
// @ts-expect-error plain JS module without type declarations
import { BigSaver } from '../panel/tram/saver.js'
// @ts-expect-error plain JS module without type declarations
import { FilterModel } from '../panel/tram/filter.js'
// @ts-expect-error plain JS module without type declarations
import { ThemeStore } from '../panel/tram/themes.js'
// @ts-expect-error plain JS module without type declarations
import { uploadTheme } from '../panel/tram/theme-upload.js'
import { ThemeUploads } from '../src/worker/theme-upload'

const LIMIT = 65536
const size = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).length
const tooLarge = () => Object.assign(new Error('Message exceeds the size limit.'), { code: 'too_large' })

/** Plugin storage behind Orca's panel bridge; `writing` counts writes in flight to catch overlaps. */
function bridge(seed: Record<string, unknown> = {}) {
  const data = new Map<string, unknown>(Object.entries(seed))
  const log: string[] = []
  const state = { writing: 0, overlap: 0 }
  return {
    data, log, state,
    get: async (key: string) => (data.has(key) ? structuredClone(data.get(key)) : null),
    set: async (key: string, value: unknown) => {
      if (size({ key, value }) > LIMIT) throw tooLarge()
      if (++state.writing > 1) state.overlap++
      await new Promise((resolve) => setTimeout(resolve, 1))
      state.writing--
      log.push(key)
      data.set(key, structuredClone(value))
    },
    delete: async (key: string) => void data.delete(key),
    keys: async () => [...data.keys()]
  }
}

/** Positions like the graph's: ~1500 notes with long keys, well over 64 KiB as one value. */
const positions = (n = 1500, tag = 'v') =>
  Object.fromEntries(Array.from({ length: n }, (_, i) => [`task:${tag}-some-long-synthetic-note-title-${i}`, { x: i * 1.2345678, y: 5 - i * 9.87654321 }]))

test('layout parts: a layout over 64 KiB survives a reload', async () => {
  const storage = bridge()
  const errors: unknown[] = []
  const layout = new LayoutStore(storage, { onError: (e: unknown) => errors.push(e), delay: 0 })
  const big = positions()
  assert.ok(size(big) > LIMIT, 'the test layout is bigger than one message')
  await layout.savePositions(false, big)
  assert.equal(errors.length, 0)
  assert.ok(size(storage.data.get(POSITIONS_KEY)) < 1024, 'stored as a small header plus parts')
  assert.deepEqual(await new LayoutStore(storage).positions(false), big)
})

test('layout parts: the old plain layout and folding still load, small ones stay plain', async () => {
  const old = { 'task:a': { x: 1, y: 2 } }
  const storage = bridge({ [POSITIONS_KEY]: old, [EXPANDED_KEY]: ['realm:a', 'project:b'] })
  const layout = new LayoutStore(storage, { delay: 0 })
  assert.deepEqual(await layout.positions(false), old)
  assert.deepEqual(await layout.expanded(), ['realm:a', 'project:b'])
  await layout.savePositions(false, { ...old, 'task:b': { x: 3, y: 4 } })
  assert.deepEqual((storage.data.get(POSITIONS_KEY) as any)['task:b'], { x: 3, y: 4 })
  assert.equal([...storage.data.keys()].filter((k) => k.includes('.part.')).length, 0)
  assert.deepEqual(await new LayoutStore(bridge({ [POSITIONS_KEY]: ['junk'] })).positions(false), {})
  assert.equal(await new LayoutStore(bridge()).expanded(), null)
})

test('layout parts: a failed write or read is reported with what failed, the stored layout stays whole', async () => {
  const storage = bridge()
  const errors: [unknown, string][] = []
  const layout = new LayoutStore(storage, { onError: (e: unknown, what: string) => errors.push([e, what]), delay: 0 })
  await layout.savePositions(false, positions(100))
  const realSet = storage.set
  storage.set = async (key: string, value: unknown) => { if (key === POSITIONS_KEY) throw new Error('disk full'); return realSet(key, value) }
  await layout.savePositions(false, positions())
  await layout.saveExpanded(Array.from({ length: 3000 }, (_, i) => `fact:folded-row-with-a-long-key-${i}`))
  storage.set = async () => { throw tooLarge() }
  await layout.saveExpanded(['x'])
  assert.deepEqual(errors.map(([, what]) => what), ['Graph layout', 'Tree folding'])
  assert.match(String((errors[0][0] as Error).message), /disk full/)
  storage.set = realSet
  assert.deepEqual(await layout.positions(false), positions(100))
  storage.data.delete([...storage.data.keys()].find((k) => k.startsWith(`${EXPANDED_KEY}.part.`))!)
  assert.equal(await layout.expanded(), null)
  assert.deepEqual(errors.at(-1)?.[1], 'Tree folding')
})

test('layout parts: the demo layout is separate and never replaces the vault layout', async () => {
  const storage = bridge()
  const layout = new LayoutStore(storage, { delay: 0 })
  const vault = positions(1500, 'vault')
  await layout.savePositions(false, vault)
  await layout.savePositions(true, positions(40, 'demo'))
  assert.deepEqual(await layout.positions(false), vault)
  assert.deepEqual(Object.keys(await layout.positions(true)).length, 40)
  assert.ok(storage.data.has(`${POSITIONS_KEY}.demo`))
})

test('layout parts: saves are queued, never overlap, and only the latest value per key is written', async () => {
  const storage = bridge()
  const saver = new BigSaver(storage, { delay: 5 })
  const done = [1, 2, 3, 4].map((n) => saver.save('graph', positions(1200, `n${n}`)))
  void saver.save('tree', ['a'])
  await Promise.all(done)
  await saver.flush()
  assert.equal(storage.state.overlap, 0)
  assert.equal(Object.keys((await new BigSaver(storage).read('graph')) as object)[0], 'task:n4-some-long-synthetic-note-title-0')
  const headers = storage.log.filter((k) => k === 'graph')
  assert.equal(headers.length, 1, 'four saves in a burst write the layout once')
  assert.deepEqual(storage.data.get('tree'), ['a'])
})

test('layout parts: filter sets and custom themes over 64 KiB survive a reload', async () => {
  const storage = bridge({ filter: { hidden: ['task|archived'], sets: [], reach: 'graph' } })
  const errors: unknown[] = []
  const filter = await new FilterModel(storage, { onError: (e: unknown) => errors.push(e) }).load()
  assert.equal(filter.reach, 'graph')
  filter.sets = Array.from({ length: 400 }, (_, i) => ({ name: `Set ${i}`, hidden: Array.from({ length: 20 }, (_, j) => `type${j}|stage${i}`) }))
  await filter.save()
  assert.equal((await new FilterModel(storage).load()).sets.length, 400)
  const themes = await new ThemeStore(storage, { onError: (e: unknown) => errors.push(e) }).load()
  themes.list = Array.from({ length: 300 }, (_, i) => ({ id: `custom-${i}`, name: `Theme ${i}`, notes: 'x'.repeat(300) }))
  await themes.save()
  assert.equal((await new ThemeStore(storage).load()).list.length, 300)
  assert.equal(errors.length, 0)
})

test('layout parts: a theme package upload sends parts under 64 KiB the worker puts back together', async () => {
  const bytes = new Uint8Array(300 * 1024).map((_, i) => (i * 7919) % 251)
  const file = { name: 'big.zip', size: bytes.length, arrayBuffer: async () => bytes.buffer }
  let got: Buffer | null = null
  const uploads = new ThemeUploads({ importBytes: async (_name, b) => { got = b; return { ok: true, at: '', source: 'big.zip', message: 'ok', warnings: [] } as any } })
  let biggest = 0
  const result = await uploadTheme(file, async (name: string, input: any) => {
    biggest = Math.max(biggest, size({ name, input }))
    if (size({ name, input }) > LIMIT) throw tooLarge()
    return uploads.add(input)
  })
  assert.equal(result.ok, true)
  assert.ok(biggest < LIMIT, `largest part message ${biggest} bytes`)
  assert.deepEqual(new Uint8Array(got!), bytes)
})
