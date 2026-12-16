// tools/ci/orca-types.mjs: the pinned Orca typings CI's tsc uses. No Orca: only the file logic.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { copyTypes, diffTypes, listFiles, orcaCommand } from '../tools/ci/orca-types.mjs'

function tree(files) {
  const dir = mkdtempSync(join(tmpdir(), 'orca-types-'))
  for (const [f, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, f)), { recursive: true })
    writeFileSync(join(dir, f), text)
  }
  return dir
}

const TYPES = { 'tsconfig.json': '{}', 'orca/index.d.ts': 'declare module "orca" {}' }

test('orca-types: equal folders have no diff; NOTICE in the pinned copy is ignored', () => {
  const pinned = tree({ ...TYPES, NOTICE: 'MIT' })
  const generated = tree(TYPES)
  try {
    assert.deepEqual(diffTypes(pinned, generated), [])
  } finally {
    rmSync(pinned, { recursive: true }); rmSync(generated, { recursive: true })
  }
})

test('orca-types: diff names changed, new and removed files', () => {
  const pinned = tree({ ...TYPES, 'old/index.d.ts': 'x' })
  const generated = tree({ ...TYPES, 'orca/index.d.ts': 'changed', 'orca-new/index.d.ts': 'y' })
  try {
    assert.deepEqual(diffTypes(pinned, generated), [
      'new in Orca: orca-new/index.d.ts', 'changed: orca/index.d.ts', 'gone from Orca: old/index.d.ts',
    ])
  } finally {
    rmSync(pinned, { recursive: true }); rmSync(generated, { recursive: true })
  }
})

test('orca-types: copyTypes mirrors the typings and keeps NOTICE', () => {
  const src = tree(TYPES)
  const dest = tree({ NOTICE: 'MIT', 'stale/index.d.ts': 'old' })
  try {
    copyTypes(src, dest)
    assert.deepEqual(listFiles(dest), ['NOTICE', 'orca/index.d.ts', 'tsconfig.json'])
    assert.equal(readFileSync(join(dest, 'orca/index.d.ts'), 'utf8'), TYPES['orca/index.d.ts'])
    assert.deepEqual(diffTypes(dest, src), [])
  } finally {
    rmSync(src, { recursive: true }); rmSync(dest, { recursive: true })
  }
})

test('orca-types: copyTypes refuses an empty source', () => {
  const src = tree({})
  const dest = tree(TYPES)
  try {
    assert.throws(() => copyTypes(join(src, 'missing'), dest), /no typings/)
    assert.deepEqual(listFiles(dest), ['orca/index.d.ts', 'tsconfig.json'])
  } finally {
    rmSync(src, { recursive: true }); rmSync(dest, { recursive: true })
  }
})

test('orca-types: Orca CLI from ORCA_CLI_COMMAND, else orca-ide (orca on Windows)', () => {
  assert.equal(orcaCommand({ ORCA_CLI_COMMAND: '/x/orca' }, 'linux'), '/x/orca')
  assert.equal(orcaCommand({}, 'linux'), 'orca-ide')
  assert.equal(orcaCommand({}, 'win32'), 'orca')
})
