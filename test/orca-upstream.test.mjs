// tools/ci/orca-upstream.mjs: comparing pinned Orca typings with a release's. No network here.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compare, lineDiff, normalize, SOURCES } from '../tools/ci/orca-upstream.mjs'

const HOST = '// Host API 1.10 types\n"workspace.list": { params: x }\n"terminal.read": { params: y }\n'
function texts(host) {
  return Object.fromEntries(Object.keys(SOURCES).map((p) => [p, p === 'orca-host/index.d.ts' ? host : `// ${p}\n`]))
}

test('orca-upstream: the header orca plugin types adds and trailing space are ignored', () => {
  assert.equal(normalize('// Written by `orca plugin types`; x\nabc  \n\n'), 'abc')
})

test('orca-upstream: equal typings are the same', () => {
  const r = compare(texts(HOST), texts(HOST))
  assert.deepEqual([r.same, r.breaking, r.files.length], [true, false, 0])
})

test('orca-upstream: a change elsewhere is not breaking; a removed method TRAM Kit calls is', () => {
  const other = compare(texts(HOST), texts(HOST.replace('"terminal.read"', '"terminal.readAll"')))
  assert.deepEqual([other.same, other.breaking], [false, false])
  const gone = compare(texts(HOST), texts(HOST.replace('"workspace.list": { params: x }\n', '').replace('1.10', '2.0')))
  assert.equal(gone.breaking, true)
  assert.deepEqual(gone.hostApi, { pinned: '1.10', upstream: '2.0' })
  assert.match(gone.files[0].hits[0], /workspace\.list/)
})

test('orca-upstream: lineDiff counts repeated lines', () => {
  assert.deepEqual(lineDiff('a\na\nb', 'a\nb\nc'), { gone: ['a'], added: ['c'] })
})
