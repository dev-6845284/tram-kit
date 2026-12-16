#!/usr/bin/env node
// Pinned copy of the Orca plugin typings, so CI can run `tsc -p .` without Orca.
//
// tsconfig.json extends .orca/types, which `orca plugin types .` writes and .gitignore keeps out
// of the repository. Orca's CLI ships only inside the Orca app (not on npm), so CI cannot make
// them. tools/ci/orca-types/ holds a committed copy (Orca is MIT licensed, see NOTICE there).
//
//   node tools/ci/orca-types.mjs install   copy the pinned typings to .orca/types (CI does this)
//   node tools/ci/orca-types.mjs check     run `orca plugin types .`, fail if the pinned copy differs
//   node tools/ci/orca-types.mjs update    run `orca plugin types .`, refresh the pinned copy
//
// `check` runs in tools/release.mjs. After an Orca update it fails until you run `update` and
// commit tools/ci/orca-types. Orca's CLI: $ORCA_CLI_COMMAND, else orca-ide (orca on Windows).
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

export const PINNED = 'tools/ci/orca-types'
export const GENERATED = '.orca/types'
/** Files in the pinned folder that `orca plugin types` does not write. */
export const EXTRA = new Set(['NOTICE'])

/** Relative paths (with /) of every file under dir, sorted; [] when dir is missing. */
export function listFiles(dir) {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => relative(dir, join(e.parentPath ?? e.path, e.name)).split(sep).join('/'))
    .sort()
}

/** Differences between the pinned and generated folders, as readable lines; [] when equal. */
export function diffTypes(pinnedDir, generatedDir) {
  const pinned = listFiles(pinnedDir).filter((f) => !EXTRA.has(f))
  const generated = listFiles(generatedDir)
  const out = []
  for (const f of generated) {
    if (!pinned.includes(f)) out.push(`new in Orca: ${f}`)
    else if (!readFileSync(join(pinnedDir, f)).equals(readFileSync(join(generatedDir, f)))) out.push(`changed: ${f}`)
  }
  for (const f of pinned) if (!generated.includes(f)) out.push(`gone from Orca: ${f}`)
  return out
}

/** Replaces dest's typings with src's, keeping nothing else (EXTRA files in dest survive). */
export function copyTypes(srcDir, destDir) {
  if (!listFiles(srcDir).length) throw new Error(`${srcDir} has no typings`)
  for (const f of listFiles(destDir)) if (!EXTRA.has(f)) rmSync(join(destDir, f))
  mkdirSync(destDir, { recursive: true })
  for (const f of listFiles(srcDir)) {
    if (EXTRA.has(f)) continue
    mkdirSync(dirname(join(destDir, f)), { recursive: true })
    cpSync(join(srcDir, f), join(destDir, f))
  }
}

export function orcaCommand(env = process.env, platform = process.platform) {
  return env.ORCA_CLI_COMMAND || (platform === 'win32' ? 'orca' : 'orca-ide')
}

function generate(root) {
  const r = spawnSync(orcaCommand(), ['plugin', 'types', '.'], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' })
  if (r.status !== 0) throw new Error(`orca plugin types failed (exit ${r.status ?? r.error?.message})`)
}

/** Runs one subcommand; returns the exit code. */
export function run(cmd, root, log = console.log, err = console.error) {
  const pinned = join(root, PINNED)
  const generated = join(root, GENERATED)
  if (cmd === 'install') {
    copyTypes(pinned, generated)
    log(`orca-types: copied ${PINNED} to ${GENERATED}`)
    return 0
  }
  if (cmd !== 'check' && cmd !== 'update') {
    err('usage: node tools/ci/orca-types.mjs install|check|update')
    return 2
  }
  generate(root)
  if (cmd === 'update') {
    copyTypes(generated, pinned)
    log(`orca-types: refreshed ${PINNED}; commit it`)
    return 0
  }
  const diff = diffTypes(pinned, generated)
  if (!diff.length) return (log(`orca-types: ${PINNED} matches this Orca`), 0)
  for (const line of diff) err(`orca-types: ${line}`)
  err(`orca-types: ${PINNED} is stale; run \`node tools/ci/orca-types.mjs update\` and commit it`)
  return 1
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
  try {
    process.exit(run(process.argv[2], root))
  } catch (e) {
    console.error(`orca-types: ${e.message}`)
    process.exit(1)
  }
}
