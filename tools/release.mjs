#!/usr/bin/env node
// Tags a TRAM Kit release. Machines install the plugin from version tags (vX.Y.Z) and
// `orca plugin update` moves them to the newest tag, so a release is one annotated tag.
// Checks: on main, clean tree, main equal to origin/main, the version in orca-plugin.json is new
// and higher than every existing vX.Y.Z tag, then `plugin validate`, `plugin test`, the pinned Orca
// typings check (tools/ci/orca-types.mjs, which CI's tsc uses) and `tsc` pass.
// Then it creates the annotated tag v<version> at HEAD and pushes only that tag.
// Usage: node tools/release.mjs [--dry-run]
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { depsDir, depsModules } from '../build/deps.mjs'

export const REMOTE = 'origin'
export const BRANCH = 'main'
const VERSION_RE = /^(\d+)\.(\d+)\.(\d+)$/

/** Runs git in `cwd`; returns trimmed stdout, throws on a non-zero exit. */
export function gitRunner(cwd, env = process.env) {
  return (args) => execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}

const tryGit = (git, args) => {
  try { return git(args) } catch { return null }
}

export function parseVersion(text) {
  const m = VERSION_RE.exec(text ?? '')
  return m ? m.slice(1, 4).map(Number) : null
}

export function compareVersions(a, b) {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i]
  return 0
}

export function checkBranch(git, branch = BRANCH) {
  const current = tryGit(git, ['symbolic-ref', '--short', '-q', 'HEAD'])
  return current === branch ? null : `not on ${branch} (HEAD is ${current ?? 'detached'}); release from ${branch}`
}

export function checkClean(git) {
  const status = git(['status', '--porcelain'])
  return status ? `working tree is not clean; commit or stash first:\n${status}` : null
}

/** Fetches origin and requires HEAD to equal origin/main (pushed and nothing to pull). */
export function checkUpToDate(git, remote = REMOTE, branch = BRANCH) {
  git(['fetch', '--quiet', '--tags', remote, branch])
  const head = git(['rev-parse', 'HEAD'])
  const upstream = git(['rev-parse', `refs/remotes/${remote}/${branch}`])
  if (head === upstream) return null
  const [behind, ahead] = git(['rev-list', '--left-right', '--count', `${upstream}...${head}`]).split(/\s+/).map(Number)
  if (ahead && !behind) return `${branch} is ${ahead} commit(s) ahead of ${remote}/${branch}; push ${branch} first`
  if (behind && !ahead) return `${branch} is ${behind} commit(s) behind ${remote}/${branch}; pull first`
  return `${branch} and ${remote}/${branch} have diverged (${ahead} ahead, ${behind} behind)`
}

/** Reads the committed version; it must be X.Y.Z, untagged here and on origin, above every vX.Y.Z tag. */
export function checkVersion(git, remote = REMOTE) {
  const manifest = JSON.parse(git(['show', 'HEAD:orca-plugin.json']))
  const version = manifest.version
  const parsed = parseVersion(version)
  if (!parsed) return { version, error: `orca-plugin.json version "${version}" is not X.Y.Z` }
  const tag = `v${version}`
  if (tryGit(git, ['rev-parse', '-q', '--verify', `refs/tags/${tag}`])) return { version, tag, error: `${tag} already exists locally; bump the version in orca-plugin.json` }
  if (git(['ls-remote', '--tags', remote, `refs/tags/${tag}`])) return { version, tag, error: `${tag} already exists on ${remote}; bump the version in orca-plugin.json` }
  const newest = newestTag(git)
  if (newest && compareVersions(parsed, newest.parsed) <= 0) {
    return { version, tag, error: `${tag} is not above the newest release ${newest.tag}; Orca updates to the highest vX.Y.Z tag` }
  }
  return { version, tag, error: null }
}

export function newestTag(git) {
  const tags = git(['tag', '--list', 'v*']).split('\n').filter(Boolean)
  return tags.map((tag) => ({ tag, parsed: parseVersion(tag.slice(1)) }))
    .filter((t) => t.parsed)
    .sort((a, b) => compareVersions(b.parsed, a.parsed))[0] ?? null
}

/** The commands a release must pass, run from the repo root. */
export function testCommands(root, env = process.env, platform = process.platform) {
  const orca = env.ORCA_CLI_COMMAND || (platform === 'win32' ? 'orca' : 'orca-ide')
  // TypeScript from the build tooling install outside the plugin folder (build/deps.mjs).
  const tsc = join(depsModules(depsDir(env, platform)), 'typescript', 'bin', 'tsc')
  return [
    { label: 'orca plugin validate', cmd: orca, args: ['plugin', 'validate', '.'] },
    { label: 'orca plugin test', cmd: orca, args: ['plugin', 'test', '.'] },
    { label: 'pinned Orca types', cmd: process.execPath, args: [join(root, 'tools/ci/orca-types.mjs'), 'check'] },
    { label: 'tsc', cmd: process.execPath, args: [tsc, '-p', '.'], needs: tsc },
  ]
}

export function shRunner(cwd) {
  return ({ cmd, args }) => spawnSync(cmd, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' }).status
}

export function runTests(commands, sh, log) {
  for (const c of commands) {
    if (c.needs && !existsSync(c.needs)) return `${c.label}: ${c.needs} is missing; run \`node build/deps.mjs install\``
    log(`- ${c.label}`)
    const status = sh(c)
    if (status !== 0) return `${c.label} failed (exit ${status})`
  }
  return null
}

/** Runs every check, then tags and pushes unless dryRun. Returns { ok, tag, errors }. */
export function release({ git, sh, commands, dryRun = false, log = console.log, remote = REMOTE }) {
  const errors = [checkBranch(git), checkClean(git)].filter(Boolean)
  if (!errors.length) errors.push(...[checkUpToDate(git, remote)].filter(Boolean))
  const v = errors.length ? null : checkVersion(git, remote)
  if (v?.error) errors.push(v.error)
  if (errors.length) return { ok: false, errors }
  const testError = runTests(commands, sh, log)
  if (testError) return { ok: false, tag: v.tag, errors: [testError] }
  const head = git(['rev-parse', 'HEAD'])
  if (dryRun) {
    log(`dry run: would tag ${v.tag} at ${head.slice(0, 7)} and push it to ${remote}`)
    return { ok: true, tag: v.tag, head, dryRun: true, errors: [] }
  }
  git(['tag', '-a', v.tag, '-m', `TRAM Kit ${v.version}`, head])
  try {
    git(['push', remote, `refs/tags/${v.tag}`])
  } catch (err) {
    git(['tag', '-d', v.tag])
    return { ok: false, tag: v.tag, errors: [`pushing ${v.tag} failed; local tag removed: ${err.stderr || err.message}`] }
  }
  log(`released ${v.tag} at ${head.slice(0, 7)}`)
  return { ok: true, tag: v.tag, head, errors: [] }
}

function main() {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..')
  const dryRun = process.argv.includes('--dry-run')
  const result = release({ git: gitRunner(root), sh: shRunner(root), commands: testCommands(root), dryRun })
  for (const e of result.errors) console.error(`release: ${e}`)
  process.exit(result.ok ? 0 : 1)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) main()
