// tools/release.mjs checks against throwaway Git repos: a bare "origin" and a clone on main.
// No network and no Orca: the test commands are stubbed.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  checkBranch, checkClean, checkUpToDate, checkVersion, compareVersions, gitRunner, newestTag, parseVersion, release,
} from '../tools/release.mjs'

const ENV = {
  ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: join(tmpdir(), 'tram-release-no-global'),
  GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.invalid', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.invalid',
}
const quiet = () => {}
const passing = () => 0

function setup(version = '1.2.3') {
  const dir = mkdtempSync(join(tmpdir(), 'tram-release-'))
  const origin = join(dir, 'origin.git')
  const work = join(dir, 'work')
  gitRunner(dir, ENV)(['init', '-q', '--bare', '-b', 'main', origin])
  gitRunner(dir, ENV)(['init', '-q', '-b', 'main', work])
  const git = gitRunner(work, ENV)
  git(['remote', 'add', 'origin', origin])
  const commit = (v, msg = `version ${v}`) => {
    writeFileSync(join(work, 'orca-plugin.json'), JSON.stringify({ id: 'tram-kit', version: v }))
    git(['add', 'orca-plugin.json'])
    git(['commit', '-q', '-m', msg])
  }
  commit(version)
  git(['push', '-q', 'origin', 'main'])
  const done = () => rmSync(dir, { recursive: true, force: true })
  return { dir, work, origin, git, commit, done }
}

test('versions parse as X.Y.Z only and compare numerically', () => {
  assert.deepEqual(parseVersion('0.5.10'), [0, 5, 10])
  assert.equal(parseVersion('0.5'), null)
  assert.equal(parseVersion('1.0.0-beta'), null)
  assert.ok(compareVersions([0, 5, 10], [0, 5, 9]) > 0)
})

test('a fresh, pushed main passes every check', () => {
  const r = setup()
  try {
    assert.equal(checkBranch(r.git), null)
    assert.equal(checkClean(r.git), null)
    assert.equal(checkUpToDate(r.git), null)
    assert.deepEqual(checkVersion(r.git), { version: '1.2.3', tag: 'v1.2.3', error: null })
  } finally { r.done() }
})

test('another branch, a dirty tree or an untracked file is refused', () => {
  const r = setup()
  try {
    writeFileSync(join(r.work, 'stray.txt'), 'x')
    assert.match(checkClean(r.git), /not clean/)
    rmSync(join(r.work, 'stray.txt'))
    r.git(['checkout', '-q', '-b', 'feature'])
    assert.match(checkBranch(r.git), /not on main \(HEAD is feature\)/)
  } finally { r.done() }
})

test('unpushed or missing upstream commits are refused', () => {
  const r = setup()
  try {
    r.commit('1.2.4')
    assert.match(checkUpToDate(r.git), /1 commit\(s\) ahead.*push main first/)
    r.git(['push', '-q', 'origin', 'main'])
    r.git(['reset', '-q', '--hard', 'HEAD~1'])
    assert.match(checkUpToDate(r.git), /1 commit\(s\) behind.*pull first/)
  } finally { r.done() }
})

test('a version already tagged here or on origin, or not above the newest tag, is refused', () => {
  const r = setup()
  try {
    r.git(['tag', '-a', 'v1.2.3', '-m', 'x'])
    assert.match(checkVersion(r.git).error, /already exists locally/)
    r.git(['push', '-q', 'origin', 'refs/tags/v1.2.3'])
    r.git(['tag', '-d', 'v1.2.3'])
    assert.match(checkVersion(r.git).error, /already exists on origin/)
    r.git(['fetch', '-q', '--tags', 'origin'])
    r.commit('1.2.2')
    assert.match(checkVersion(r.git).error, /not above the newest release v1\.2\.3/)
    assert.equal(newestTag(r.git).tag, 'v1.2.3')
  } finally { r.done() }
})

test('dry run checks everything and creates no tag', () => {
  const r = setup()
  try {
    const ran = []
    const result = release({ git: r.git, sh: (c) => (ran.push(c.label), 0), commands: [{ label: 'validate' }, { label: 'test' }], dryRun: true, log: quiet })
    assert.equal(result.ok, true)
    assert.equal(result.tag, 'v1.2.3')
    assert.deepEqual(ran, ['validate', 'test'])
    assert.equal(r.git(['tag', '--list']), '')
    assert.equal(r.git(['ls-remote', '--tags', 'origin']), '')
  } finally { r.done() }
})

test('a failing test command stops the release before tagging', () => {
  const r = setup()
  try {
    const result = release({ git: r.git, sh: (c) => (c.label === 'test' ? 1 : 0), commands: [{ label: 'validate' }, { label: 'test' }], log: quiet })
    assert.equal(result.ok, false)
    assert.match(result.errors[0], /test failed \(exit 1\)/)
    assert.equal(r.git(['tag', '--list']), '')
  } finally { r.done() }
})

test('a release creates an annotated tag at HEAD and pushes only that tag', () => {
  const r = setup()
  try {
    r.git(['tag', 'local-only'])
    const result = release({ git: r.git, sh: passing, commands: [], log: quiet })
    assert.equal(result.ok, true)
    assert.equal(r.git(['cat-file', '-t', 'v1.2.3']), 'tag')
    assert.equal(r.git(['rev-parse', 'v1.2.3^{commit}']), r.git(['rev-parse', 'HEAD']))
    const remoteTags = r.git(['ls-remote', '--tags', 'origin']).split('\n').map((l) => l.split('\t')[1])
    assert.deepEqual(remoteTags, ['refs/tags/v1.2.3', 'refs/tags/v1.2.3^{}'])
    assert.match(release({ git: r.git, sh: passing, commands: [], log: quiet }).errors[0], /already exists locally/)
  } finally { r.done() }
})
