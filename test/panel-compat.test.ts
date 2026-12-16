// The panel's Orca compatibility checks (panel/tram/compat.js, docs/orca-compat.md).
import { assert, test } from 'orca/testing'
// @ts-expect-error plain JS module without type declarations
import { brokenMessage, compatNotice, FRAME_CORE, frameProblems } from '../panel/tram/compat.js'

const fn = () => undefined
const frame = () => ({ plugin: { request: fn, on: fn }, storage: { get: fn, set: fn }, on: fn })

test('panel compat: a complete frame API has no problems', () => {
  assert.deepEqual(frameProblems(frame()), [])
})

test('panel compat: names each missing frame member, and a missing window.orca', () => {
  const f = frame() as Record<string, unknown>
  delete (f.plugin as Record<string, unknown>).on
  assert.deepEqual(frameProblems(f), ['orca.plugin.on is missing: the panel gets no updates from its worker'])
  assert.match(frameProblems(undefined)[0], /window\.orca is missing/)
  assert.equal(frameProblems({}).length, FRAME_CORE.length)
  assert.match(brokenMessage(['x']).lines.at(-1), /orca plugin update/)
})

test('panel compat: footer notice from the worker report', () => {
  assert.equal(compatNotice(null), '')
  assert.equal(compatNotice({ ok: true }), '')
  assert.match(compatNotice({ ok: false, fatal: true, missing: [] }), /not compatible/)
  assert.equal(compatNotice({ ok: false, fatal: false, missing: [{ method: 'agents.list', feature: 'agent status in the graph' }] }),
    'this Orca lacks: agent status in the graph')
})
