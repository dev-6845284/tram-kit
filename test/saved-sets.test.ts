// SAVED SETS: saved tree selections must survive a plugin reload. Orca's panel bridge refuses a
// message over 64 KiB (`too_large`) before it reaches storage; the selection with its saved sets
// (each a full copy of the unticked keys) passed that on a vault of ~1000 notes, every save failed
// silently and the sets were gone after a reload. The stand-in below refuses big writes the same
// way. Synthetic keys only.
import { assert, test } from 'orca/testing'
// @ts-expect-error plain JS module without type declarations
import { PART_BYTES, PARTS_FORMAT, readBig, splitText, writeBig } from '../panel/tram/big-store.js'
// @ts-expect-error plain JS module without type declarations
import { Selection } from '../panel/tram/tree-model.js'

const LIMIT = 65536
const size = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).length

/** Plugin storage behind Orca's panel bridge: a message over 64 KiB is refused and nothing is written. */
function bridge(seed: Record<string, unknown> = {}) {
  const data = new Map<string, unknown>(Object.entries(seed))
  const log: string[] = []
  return {
    data, log,
    get: async (key: string) => (data.has(key) ? structuredClone(data.get(key)) : null),
    set: async (key: string, value: unknown) => {
      if (size({ key, value }) > LIMIT) throw Object.assign(new Error('Message exceeds the size limit.'), { code: 'too_large' })
      log.push(key)
      data.set(key, structuredClone(value))
    },
    delete: async (key: string) => void data.delete(key),
    keys: async () => [...data.keys()]
  }
}

/** About as many unticked keys as the user's vault had (996, ~35 bytes each). */
const manyKeys = (n = 1000, tag = 'k') => Array.from({ length: n }, (_, i) => `fact-${tag}-some-long-synthetic-title-${i}`)
const PROJECT = { id: 'e3113364-0000-4000-8000-00000000a001', name: 'Recipe app' }

async function reload(storage: ReturnType<typeof bridge>, errors: unknown[] = []) {
  return new Selection(storage, { onError: (e: unknown) => errors.push(e) }).load()
}

test('saved sets: sets, project links and the pin survive a reload on a large vault', async () => {
  const storage = bridge()
  const errors: unknown[] = []
  const sel = await reload(storage, errors)
  for (const k of manyKeys()) sel.off.add(k)
  sel.saveSet('Focus')
  sel.linkActive(PROJECT)
  sel.off.delete(manyKeys()[0])
  sel.saveSet('Wide')
  sel.pinGlobal = false
  assert.equal(await sel.save(), true)
  assert.ok(size(storage.data.get('selection')) < 1024, 'big value stored as a small header plus parts')
  const again = await reload(storage)
  assert.deepEqual(again.sets.map((s: any) => s.name), ['Focus', 'Wide'])
  assert.deepEqual(again.forProject(PROJECT.id)?.name, 'Focus')
  assert.equal(again.sets[0].off.length, 1000)
  assert.equal(again.off.size, 999)
  assert.equal(again.active, 'Wide')
  assert.equal(again.pinGlobal, false)
  assert.equal(errors.length, 0)
})

test('saved sets: the old plain format still loads, and small selections stay plain', async () => {
  const old = { off: ['a'], sets: [{ name: 'Old', off: ['a'], project: null }], active: 'Old', reach: 'both' }
  const storage = bridge({ selection: old })
  const sel = await reload(storage)
  assert.deepEqual(sel.sets.map((s: any) => s.name), ['Old'])
  assert.equal(sel.pinGlobal, true)  // stored before GLOBAL PIN: default on
  await sel.save()
  assert.deepEqual((storage.data.get('selection') as any).sets[0].name, 'Old')
  assert.equal([...storage.data.keys()].filter((k) => k.includes('.part.')).length, 0)
})

test('saved sets: fields from a newer version are kept, broken sets are dropped', async () => {
  const storage = bridge({ selection: { off: [], sets: [{ name: 'A', off: [], colour: 'red' }, { name: '', off: [] }, null, { name: 'B' }], future: { x: 1 } } })
  const sel = await reload(storage)
  assert.deepEqual(sel.sets.map((s: any) => s.name), ['A'])
  sel.saveSet('A')
  await sel.save()
  const saved = storage.data.get('selection') as any
  assert.deepEqual(saved.future, { x: 1 })
  assert.equal(saved.sets[0].colour, 'red')
})

test('saved sets: a failed read never lets a save replace the stored sets', async () => {
  const storage = bridge({ selection: { off: [], sets: [{ name: 'Keep', off: ['x'] }], active: null } })
  const realGet = storage.get
  let fail = true
  storage.get = async (key: string) => { if (fail) throw new Error('bridge not ready'); return realGet(key) }
  const errors: unknown[] = []
  const sel = await reload(storage, errors)
  assert.equal(sel.ready, false)
  assert.equal(errors.length, 1)
  fail = false
  sel.saveSet('Mine')  // made in the panel meanwhile
  assert.equal(await sel.save(), true)
  const again = await reload(storage)
  assert.deepEqual(again.sets.map((s: any) => s.name), ['Keep', 'Mine'])
})

test('saved sets: a refused write is reported, not swallowed, and the stored value stays whole', async () => {
  const storage = bridge()
  const sel = await reload(storage)
  sel.saveSet('First')
  await sel.save()
  const errors: unknown[] = []
  sel.onError = (e: unknown) => errors.push(e)
  const realSet = storage.set
  storage.set = async (key: string, value: unknown) => { if (key === 'selection') throw new Error('disk full'); return realSet(key, value) }
  for (const k of manyKeys()) sel.off.add(k)
  sel.saveSet('Second')
  assert.equal(await sel.save(), false)
  assert.equal(errors.length, 1)
  storage.set = realSet
  const again = await reload(storage)
  assert.deepEqual(again.sets.map((s: any) => s.name), ['First'])
  assert.equal([...storage.data.keys()].length >= 1, true)
})

test('saved sets: saves during a write fold into one more write, the last state wins', async () => {
  const storage = bridge()
  const sel = await reload(storage)
  sel.saveSet('A')
  const first = sel.save()
  sel.saveSet('B')
  void sel.save()
  sel.saveSet('C')
  void sel.save()
  await first
  while (sel.writing) await sel.writing
  assert.deepEqual((await reload(storage)).sets.map((s: any) => s.name), ['A', 'B', 'C'])
  assert.equal(storage.log.filter((k) => k === 'selection').length, 2)
})

test('saved sets: the demo has its own selection, the vault sets are untouched', async () => {
  const storage = bridge()
  const sel = await reload(storage)
  sel.off.add('real-1')
  sel.saveSet('Real')
  await sel.save()
  assert.equal(await sel.useScope('demo'), true)
  assert.deepEqual(sel.sets, [])
  sel.off = new Set(['demo-a', 'demo-b'])  // untick all in the demo
  sel.saveSet('Demo set')
  await sel.save()
  await sel.useScope('vault')
  assert.deepEqual(sel.sets.map((s: any) => s.name), ['Real'])
  assert.deepEqual([...sel.off], ['real-1'])
  assert.deepEqual((storage.data.get('selection.demo') as any).sets[0].name, 'Demo set')
  assert.equal(await sel.useScope('vault'), false)
})

test('saved sets: start-up order, a demo switch while the first read runs keeps the demo scope', async () => {
  const storage = bridge({ selection: { off: ['v'], sets: [{ name: 'Vault', off: ['v'] }] } })
  const sel = new Selection(storage)
  const first = sel.load()
  const swap = sel.useScope('demo')
  await Promise.all([first, swap])
  assert.equal(sel.scope, 'demo')
  assert.deepEqual(sel.sets, [])
  await sel.save()
  assert.deepEqual((storage.data.get('selection') as any).sets[0].name, 'Vault')
})

test('big store: parts stay under the bridge limit, rejoin exactly, old parts are removed', async () => {
  const storage = bridge()
  const value = { list: manyKeys(4000), text: 'ąčę 🎄 '.repeat(5000) }
  await writeBig(storage, 'big', value)
  const header = storage.data.get('big') as any
  assert.equal(header.format, PARTS_FORMAT)
  assert.deepEqual(await readBig(storage, 'big'), value)
  await writeBig(storage, 'big', { small: true })
  assert.deepEqual(await readBig(storage, 'big'), { small: true })
  assert.deepEqual([...storage.data.keys()], ['big'])
  for (const part of splitText('🎄'.repeat(20000) + 'x', 1000)) {
    assert.ok(new TextEncoder().encode(part).length <= 1000)
    assert.doesNotMatch(part, /^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/)
  }
  assert.ok(PART_BYTES < LIMIT / 2 + 1)
})

test('big store: a missing part is a read error, not an empty value', async () => {
  const storage = bridge()
  await writeBig(storage, 'big', { list: manyKeys(3000) })
  const part = [...storage.data.keys()].find((k) => k.includes('.part.'))!
  storage.data.delete(part)
  await assert.rejects(() => readBig(storage, 'big'), /missing/)
})
