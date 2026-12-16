#!/usr/bin/env node
// Compares the pinned Orca typings (tools/ci/orca-types) with an Orca release's, straight from
// github.com/stablyai/orca, so CI can watch Orca releases without an Orca install
// (docs/orca-compat.md). Orca commits the typings `orca plugin types` writes under
// resources/plugins/types and resources/plugins/declarative.
//
//   node tools/ci/orca-upstream.mjs [vX.Y.Z|latest] [--json]
//
// Exit 0: same as pinned. 1: the typings changed, nothing TRAM Kit uses was removed or changed.
// 3: a line TRAM Kit depends on was removed or changed (review before the next Orca update lands).
// 2: usage or network error. The release text is not read: it is untrusted prose.
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { listFiles, PINNED } from './orca-types.mjs'

const REPO = 'stablyai/orca'
/** Pinned file -> the upstream files it is made of, joined in this order. */
export const SOURCES = {
  'orca/index.d.ts': ['declarative/orca.d.ts', 'declarative/orca-components.d.ts', 'declarative/orca-components-layout.d.ts', 'declarative/orca-components-data.d.ts'],
  'orca-frame/index.d.ts': ['types/orca-frame.d.ts'],
  'orca-host/index.d.ts': ['types/orca-host.d.ts'],
  'orca-services/index.d.ts': ['types/orca-services.d.ts'],
  'orca-testing/index.d.ts': ['types/orca-testing.d.ts'],
  'orca-worker/index.d.ts': ['types/orca-worker.d.ts']
}
/** What TRAM Kit touches in Orca's plugin API (docs/orca-compat.md, "What TRAM Kit uses"). */
export const TOUCHPOINTS = [
  '"workspace.list"', '"project.list"', '"agents.list"', '"plugin.request"', '"storage.get"', '"storage.set"',
  '"settings.get"', '"settings.set"', '"workspace.changed"', '"agent.status.changed"', 'HostApiVersion',
  'grantedCapabilities', 'PluginBridgeApi', 'PanelsApi', 'StorageApi', 'SettingsApi', 'FrameEvents', 'theme:',
  'handle<', 'post<', 'onDidChange', 'log(message', 'export type Activate', 'request<', 'mountWorker', 'mockHost'
]
const HEADER = /^\/\/ Written by `orca plugin types`.*\n/

/** Text as compared: without the header `orca plugin types` adds, trailing space trimmed. */
export function normalize(text) {
  return text.replace(HEADER, '').split('\n').map((l) => l.trimEnd()).join('\n').trimEnd()
}

/** Lines of `before` missing from `after` (a removal or a change), and lines new in `after`. */
export function lineDiff(before, after) {
  const count = (lines) => lines.reduce((m, l) => m.set(l, (m.get(l) ?? 0) + 1), new Map())
  const a = count(before.split('\n'))
  const b = count(after.split('\n'))
  const gone = [...a].filter(([l, n]) => l.trim() && (b.get(l) ?? 0) < n).map(([l]) => l.trim())
  const added = [...b].filter(([l, n]) => l.trim() && (a.get(l) ?? 0) < n).map(([l]) => l.trim())
  return { gone, added }
}

/** Compares pinned texts with upstream texts (both keyed by pinned path). */
export function compare(pinned, upstream, touchpoints = TOUCHPOINTS) {
  const files = []
  for (const path of Object.keys(SOURCES)) {
    const p = normalize(pinned[path] ?? '')
    const u = normalize(upstream[path] ?? '')
    if (p === u) continue
    const { gone, added } = lineDiff(p, u)
    const hits = gone.filter((l) => touchpoints.some((t) => l.includes(t)))
    files.push({ path, gone: gone.length, added: added.length, hits })
  }
  const hostApi = (text) => /Host API (\d+\.\d+)/.exec(text ?? '')?.[1] ?? null
  return {
    same: files.length === 0,
    breaking: files.some((f) => f.hits.length > 0),
    hostApi: { pinned: hostApi(pinned['orca-host/index.d.ts']), upstream: hostApi(upstream['orca-host/index.d.ts']) },
    files
  }
}

async function get(url) {
  const res = await fetch(url, { headers: { 'user-agent': 'tram-kit-ci' } })
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
  return res
}

async function latestTag() {
  const res = await get(`https://api.github.com/repos/${REPO}/releases/latest`)
  const tag = (await res.json()).tag_name
  if (!/^v\d+\.\d+\.\d+$/.test(tag ?? '')) throw new Error(`unexpected latest tag ${JSON.stringify(tag)}`)
  return tag
}

export async function fetchUpstream(tag) {
  const out = {}
  for (const [path, parts] of Object.entries(SOURCES)) {
    const texts = []
    for (const part of parts) texts.push(await (await get(`https://raw.githubusercontent.com/${REPO}/${tag}/resources/plugins/${part}`)).text())
    out[path] = texts.join('\n')
  }
  return out
}

export function readPinned(root) {
  const dir = join(root, PINNED)
  return Object.fromEntries(listFiles(dir).filter((f) => f in SOURCES).map((f) => [f, readFileSync(join(dir, f), 'utf8')]))
}

function report(tag, result) {
  const lines = [`Orca ${tag} plugin typings vs pinned (host API ${result.hostApi.pinned} -> ${result.hostApi.upstream}):`]
  if (result.same) lines.push('  same as pinned')
  for (const f of result.files) {
    lines.push(`  ${f.path}: ${f.gone} lines removed or changed, ${f.added} new`)
    for (const h of f.hits.slice(0, 20)) lines.push(`    touches TRAM Kit: ${h.slice(0, 200)}`)
  }
  return lines.join('\n')
}

async function main(argv) {
  const json = argv.includes('--json')
  const arg = argv.find((a) => !a.startsWith('--')) ?? 'latest'
  const tag = arg === 'latest' ? await latestTag() : arg
  if (!/^v\d+\.\d+\.\d+$/.test(tag)) throw new Error(`usage: orca-upstream.mjs [vX.Y.Z|latest] [--json]`)
  const root = resolve(fileURLToPath(new URL('../..', import.meta.url)))
  const result = compare(readPinned(root), await fetchUpstream(tag))
  console.log(json ? JSON.stringify({ tag, ...result }, null, 2) : report(tag, result))
  return result.same ? 0 : result.breaking ? 3 : 1
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => process.exit(code), (error) => {
    console.error(`orca-upstream: ${error.message}`)
    process.exit(2)
  })
}
