#!/usr/bin/env node
// Dependency table: `node tools/deps-table.mjs [--out docs/dependencies.md] [--stdout]`.
//
// Reads build/package-lock.json, rebuilds panel/vendor/graph-libs.js in memory with an esbuild
// metafile (same options as build/build.mjs, nothing written) to see which packages ship, then
// asks the npm registry (latest, licence) and OSV.dev (advisories) about every locked package.
// Writes docs/dependencies.md, unless only the generated-on date would change.
//
// Exit codes: 0 no advisory in shipped code (build-only advisories are printed as warnings),
// 1 an advisory in a shipped package or a bundled package missing from the lockfile, 2 error.
// Needs `node build/deps.mjs install` first (esbuild and the bundled packages come from there).
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { COPIED, classify, embeddedHelpers, groupPlatform, parseLock, shippedFromMetafile, unlocked } from './deps/lock.mjs'
import { advisoryDetails, queryOsv, registryInfo } from './deps/osv.mjs'
import { counts, render, sameTable } from './deps/render.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

// In-memory bundle with a metafile -> { metafile, code }.
export async function bundleMetafile(root = ROOT) {
  const { depsRequire } = await import(pathToFileURL(join(root, 'build', 'deps.mjs')).href)
  const esbuild = depsRequire()('esbuild')
  const { bundleOptions } = await import(pathToFileURL(join(root, 'build', 'bundle-options.mjs')).href)
  const result = await esbuild.build({ ...bundleOptions, write: false, metafile: true, logLevel: 'silent', absWorkingDir: join(root, 'build') })
  const js = result.outputFiles.find((f) => f.path.endsWith('.js'))
  return { metafile: result.metafile, code: js ? js.text : '' }
}

// Registry lookups for each row (a platform group asks about its first member).
async function addRegistry(rows, fetchFn) {
  await Promise.all(rows.map(async (r) => {
    const info = await registryInfo(r.members ? r.members[0] : r.name, r.version, fetchFn)
    r.latest = info.latest
    r.license = r.license ?? info.license
  }))
}

// OSV lookup for every locked package, then advisory details; attaches them to the rows.
async function addAdvisories(rows, fetchFn) {
  const queries = rows.flatMap((r) => (r.members ?? [r.name]).map((name) => ({ name, version: r.version })))
  const byKey = await queryOsv(queries, fetchFn)
  const details = await advisoryDetails([...byKey.values()].flat(), fetchFn)
  for (const r of rows) {
    const ids = new Set((r.members ?? [r.name]).flatMap((name) => byKey.get(`${name}@${r.version}`) ?? []))
    r.advisories = [...ids].sort().map((id) => details.get(id))
  }
}

// Everything except file output: { rows, helpers, unlocked }.
export async function collect({ lock, metafile, code, notices = '', copied = COPIED, fetchFn = fetch }) {
  const pkgs = parseLock(lock)
  const bytes = shippedFromMetafile(metafile)
  const rows = groupPlatform(classify(pkgs, bytes, copied))
  for (const r of rows) r.notice = r.shipped && notices.includes(`${r.name} ${r.version}`)
  await addRegistry(rows, fetchFn)
  await addAdvisories(rows, fetchFn)
  return { rows, helpers: embeddedHelpers(code), unlocked: unlocked(pkgs, bytes) }
}

export function exitCode(report) {
  const c = counts(report)
  return c.shippedAdvisories > 0 || report.unlocked.length > 0 ? 1 : 0
}

function logSummary(report, log) {
  const c = counts(report)
  log(`deps-table: ${c.shipped} shipped, ${c.helpers} inlined helper(s), ${c.build} build-only; ${c.outdated} outdated`)
  for (const r of report.rows) {
    for (const a of r.advisories) {
      const kind = r.shipped ? 'ERROR shipped' : 'warning build-only'
      log(`${kind}: ${r.name}@${r.version} ${a.id}${a.severity ? ` (${a.severity})` : ''} ${a.url}`)
    }
  }
  for (const name of report.unlocked) log(`ERROR: ${name} is bundled but not in build/package-lock.json`)
  for (const name of c.missingNotices) log(`warning: ${name} is shipped but THIRD_PARTY_NOTICES.txt does not name its locked version`)
}

function parseArgs(argv) {
  const opts = { out: join(ROOT, 'docs', 'dependencies.md'), stdout: false }
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--out') opts.out = resolve(argv[++i])
    else if (argv[i] === '--stdout') opts.stdout = true
    else throw new Error(`unknown argument ${argv[i]}`)
  }
  return opts
}

async function main(argv) {
  const opts = parseArgs(argv)
  const lock = JSON.parse(readFileSync(join(ROOT, 'build', 'package-lock.json'), 'utf8'))
  const noticesPath = join(ROOT, 'panel', 'vendor', 'THIRD_PARTY_NOTICES.txt')
  const notices = existsSync(noticesPath) ? readFileSync(noticesPath, 'utf8') : ''
  const { metafile, code } = await bundleMetafile(ROOT)
  const report = await collect({ lock, metafile, code, notices })
  const md = render(report, new Date().toISOString().slice(0, 10))
  if (opts.stdout) process.stdout.write(md)
  else {
    const old = existsSync(opts.out) ? readFileSync(opts.out, 'utf8') : null
    if (sameTable(old, md)) console.error(`deps-table: ${opts.out} unchanged (only the date would move)`)
    else { writeFileSync(opts.out, md); console.error(`deps-table: wrote ${opts.out}`) }
  }
  logSummary(report, (s) => console.error(s))
  return exitCode(report)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => process.exit(code), (error) => {
    console.error(`deps-table: ${error.message}`)
    process.exit(2)
  })
}
