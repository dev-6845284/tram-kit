#!/usr/bin/env node
// Where the build tooling from build/package.json (esbuild, TypeScript, @types/node, lucide-static
// and the graph libraries the vendor bundle is made from) is installed: OUTSIDE the plugin folder.
// `orca plugin inspect` and folder installs count every file in the plugin folder (at most 2,000
// files and 50 MiB, node_modules included), and an install of these is about 128 MB.
//
// The install lives in <cache>/tram-kit/build-deps/<first 16 hex of sha256(package-lock.json)>,
// so worktrees with the same lockfile share one install. <cache> is $XDG_CACHE_HOME or ~/.cache
// (Windows: %LOCALAPPDATA%). TRAM_BUILD_DEPS names another folder instead.
//
//   node build/deps.mjs install [--force] [npm ci flags…]
//                                     npm ci there (skipped when it is already current) and write
//                                     .orca/build-deps.json, which tsconfig.json extends
//   node build/deps.mjs path         print the folder
//   node build/deps.mjs tsc [args…]  run the installed TypeScript (e.g. `tsc -p .`)
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const BUILD = dirname(fileURLToPath(import.meta.url))
export const ROOT = resolve(BUILD, '..')
/** Files copied next to the install; npm reads them there. */
const MANIFESTS = ['package.json', 'package-lock.json', '.npmrc']
const STAMP = '.tram-build-deps'
export const TSCONFIG = '.orca/build-deps.json'

export function lockHash(build = BUILD) {
  return createHash('sha256').update(readFileSync(join(build, 'package-lock.json'))).digest('hex').slice(0, 16)
}

export function cacheRoot(env = process.env, platform = process.platform, home = homedir()) {
  if (platform === 'win32') return env.LOCALAPPDATA || join(home, 'AppData', 'Local')
  return env.XDG_CACHE_HOME || join(home, '.cache')
}

/** The folder that holds node_modules/ for the build tooling. */
export function depsDir(env = process.env, platform = process.platform, build = BUILD) {
  if (env.TRAM_BUILD_DEPS) return resolve(env.TRAM_BUILD_DEPS)
  return join(cacheRoot(env, platform), 'tram-kit', 'build-deps', lockHash(build))
}

export const depsModules = (dir = depsDir()) => join(dir, 'node_modules')

const MISSING = 'build tooling is not installed: run `node build/deps.mjs install`'

/** Throws a clear error unless the install for the current lockfile is there. */
export function assertInstalled(dir = depsDir()) {
  if (!existsSync(join(depsModules(dir), 'esbuild', 'package.json'))) throw new Error(`${MISSING} (looked in ${dir})`)
  return dir
}

/** `require` that resolves packages from the build tooling install. */
export function depsRequire(dir = depsDir()) {
  assertInstalled(dir)
  return createRequire(join(dir, 'package.json'))
}

/** Path of a file inside an installed package, e.g. depsFile('lucide-static/package.json'). */
export const depsFile = (rel, dir = depsDir()) => join(depsModules(assertInstalled(dir)), rel)

/** The tsconfig fragment tsconfig.json extends: Orca's typings plus the installed @types. */
export function tsconfigFragment(dir = depsDir()) {
  return { compilerOptions: { typeRoots: ['./types', join(depsModules(dir), '@types').replaceAll('\\', '/')] } }
}

function writeTsconfig(dir, root = ROOT) {
  const file = join(root, TSCONFIG)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, `${JSON.stringify(tsconfigFragment(dir), null, 2)}\n`)
}

function npm(args, cwd) {
  const win = process.platform === 'win32'
  const r = spawnSync(win ? 'npm.cmd' : 'npm', args, { cwd, stdio: 'inherit', shell: win })
  if (r.status !== 0) throw new Error(`npm ${args.join(' ')} failed (exit ${r.status ?? r.signal})`)
}

/** npm ci into depsDir() unless the stamp says this lockfile is installed; then the tsconfig fragment. */
export function install({ dir = depsDir(), force = false, npmArgs = [], log = console.log } = {}) {
  const stamp = join(dir, STAMP)
  const want = lockHash()
  const current = existsSync(stamp) && readFileSync(stamp, 'utf8').trim() === want && existsSync(depsModules(dir))
  if (current && !force) {
    log(`build tooling is current in ${dir}`)
  } else {
    mkdirSync(dir, { recursive: true })
    for (const f of MANIFESTS) copyFileSync(join(BUILD, f), join(dir, f))
    npm(['ci', '--no-audit', '--no-fund', ...npmArgs], dir)
    writeFileSync(stamp, `${want}\n`)
    log(`build tooling installed in ${dir}`)
  }
  writeTsconfig(dir)
  if (existsSync(join(BUILD, 'node_modules'))) {
    log('note: build/node_modules is left from the old layout; move it out of the plugin folder (`orca plugin inspect` counts it)')
  }
  return dir
}

function tsc(args) {
  const bin = depsFile('typescript/bin/tsc')
  const r = spawnSync(process.execPath, [bin, ...args], { cwd: process.cwd(), stdio: 'inherit' })
  return r.status ?? 1
}

function main(argv) {
  const [cmd, ...rest] = argv
  if (cmd === 'install') install({ force: rest.includes('--force'), npmArgs: rest.filter((a) => a !== '--force') })
  else if (cmd === 'path') console.log(depsDir())
  else if (cmd === 'tsc') process.exitCode = tsc(rest)
  else {
    console.error('usage: node build/deps.mjs install [--force] [npm ci flags…] | path | tsc [args…]')
    process.exitCode = 2
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2))
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
}
