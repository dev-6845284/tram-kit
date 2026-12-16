// build/deps.mjs: the build tooling is installed outside the plugin folder, so `orca plugin
// inspect` (2,000 files, 50 MiB, node_modules counted) passes with it installed.
import { readdirSync, readFileSync } from 'node:fs'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { assert, test } from 'orca/testing'
import { cacheRoot, depsDir, lockHash, ROOT, tsconfigFragment } from '../build/deps.mjs'

test('build deps: default folder is per lockfile in the user cache, outside the plugin folder', () => {
  const dir = depsDir({ XDG_CACHE_HOME: '/c' }, 'linux')
  assert.equal(dir, join('/c', 'tram-kit', 'build-deps', lockHash()))
  assert.match(lockHash(), /^[0-9a-f]{16}$/)
  const rel = relative(ROOT, depsDir())   // absolute on Windows when the cache is on another drive
  assert.ok(rel.startsWith('..') || isAbsolute(rel), 'install folder must not be inside the plugin folder')
})

test('build deps: cache root per platform, TRAM_BUILD_DEPS overrides', () => {
  assert.equal(cacheRoot({}, 'linux', '/h'), join('/h', '.cache'))
  assert.equal(cacheRoot({ LOCALAPPDATA: 'C:\\L' }, 'win32', 'C:\\h'), 'C:\\L')
  assert.equal(depsDir({ TRAM_BUILD_DEPS: '/x/y' }, 'linux'), resolve('/x/y'))
})

test('build deps: the tsconfig fragment adds the installed @types after Orca typings', () => {
  const { typeRoots } = tsconfigFragment('/d').compilerOptions
  assert.deepEqual(typeRoots, ['./types', join('/d', 'node_modules', '@types').replaceAll('\\', '/')])
  const tsconfig = JSON.parse(readFileSync(join(ROOT, 'tsconfig.json'), 'utf8'))
  assert.ok(tsconfig.extends.includes('./.orca/build-deps.json'))
})

function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.name === 'node_modules' || e.name.startsWith('.') && e.name !== '.github') return []
    const full = join(dir, e.name)
    return e.isDirectory() ? files(full) : [full]
  })
}

test('build deps: no script, test or workflow reads build/node_modules', () => {
  const self = join('test', 'build-deps.test.mjs')
  const hits = ['build', 'tools', 'test', '.github'].flatMap((d) => files(join(ROOT, d)))
    .filter((f) => /\.(mjs|js|ts|ya?ml|json)$/.test(f) && !f.includes(`${sep}fixtures${sep}`))
    .filter((f) => !f.endsWith(self) && !f.endsWith('deps.mjs') && !f.endsWith('package-lock.json'))
    .filter((f) => /build\/node_modules|\.\.\/build\/package\.json/.test(readFileSync(f, 'utf8')))
  assert.deepEqual(hits.map((f) => relative(ROOT, f)), [])
})

test('build deps: no install scripts run, locally (build/.npmrc) or in any workflow', () => {
  assert.match(readFileSync(join(ROOT, 'build', '.npmrc'), 'utf8'), /^ignore-scripts=true$/m)
  const flows = join(ROOT, '.github', 'workflows')
  for (const name of readdirSync(flows)) {
    const text = readFileSync(join(flows, name), 'utf8')
    for (const line of text.split('\n').filter((l) => /deps\.mjs install|npm ci/.test(l) && !/^\s*#/.test(l))) {
      assert.match(line, /--ignore-scripts/, `${name}: ${line.trim()}`)
    }
  }
})
