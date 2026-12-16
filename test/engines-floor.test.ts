// engines.orca must stay an honest floor (docs/orca-compat.md, "What TRAM Kit uses"): at least the newest
// Orca release that offers every manifest field and host method TRAM Kit uses. Orca accepts only
// `>=x.y.z`, so this floor is the one version promise we can make.
//
// The Orca versions below come from `orca-ide plugin validate` on a scratch copy with a lowered
// floor (Orca 1.4.306, host API 1.10): it names the release each field or call needs. Methods with
// no warning at the lowest floor a `.ts` main allows (1.4.246) are recorded as 1.4.246.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assert, test } from 'orca/testing'
import { HOST_METHODS } from '../src/worker/compat'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

/** Host methods TRAM calls (worker and panel), with the first Orca release that has them. */
const HOST_FLOORS: Record<string, string> = {
  'agents.list': '1.4.246',            // host API 1.2
  'workspace.readContext': '1.4.246',  // host API 1.0
  'workspace.list': '1.4.247',         // host API 1.3
  'editor.readTypography': '1.4.257',  // panel, guarded by host.has
  'project.list': '1.4.259',           // host API 1.7
  'statusBar.update': '1.4.246'        // host API 1.2, worker; the statusBarItems it changes need 1.4.248
}

/** Manifest features TRAM uses, by the first Orca release that reads them. */
const MANIFEST_FLOORS: [string, string, (m: Manifest) => boolean][] = [
  ['manifestVersion 2', '1.4.245', (m) => m.manifestVersion === 2],
  ['a .ts main (Orca transpiles it)', '1.4.246', (m) => /\.m?ts$/.test(m.main ?? '')],
  ['no publisher field', '1.4.246', (m) => m.publisher === undefined],
  ['panel icon as an SVG path object', '1.4.274', (m) => (m.contributes?.panels ?? []).some((p) => typeof p.icon === 'object')],
  ['status bar items', '1.4.248', (m) => (m.contributes?.statusBarItems ?? []).length > 0],
  ['a declarative command action', '1.4.160', (m) => (m.contributes?.commands ?? []).some((c) => c.action !== undefined)],
  ['keybindings', '1.4.160', (m) => (m.contributes?.keybindings ?? []).length > 0],
  ['panel whenHidden', '1.4.291', (m) => (m.contributes?.panels ?? []).some((p) => p.whenHidden !== undefined)],
  ['plugin icon image', '1.4.160', (m) => m.icon !== undefined],
  ['listing cover and screenshots', '1.4.245', (m) => m.cover !== undefined || (m.screenshots ?? []).length > 0]
]

type Manifest = {
  manifestVersion?: number
  main?: string
  publisher?: string
  icon?: string
  cover?: { path: string; alt: string }
  screenshots?: { path: string; alt: string }[]
  engines?: { orca?: string }
  capabilities?: { kind: string }[]
  contributes?: { panels?: { icon?: unknown; whenHidden?: string }[]; statusBarItems?: unknown[]; commands?: { id?: string; action?: string }[]; keybindings?: { command: string; key: string; when?: string }[] }
}

const manifest = JSON.parse(readFileSync(join(ROOT, 'orca-plugin.json'), 'utf8')) as Manifest

function parse(v: string): number[] {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(v)
  assert.ok(m, `not x.y.z: ${v}`)
  return m.slice(1).map(Number)
}

function atLeast(a: string, b: string): boolean {
  const [x, y] = [parse(a), parse(b)]
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]
  return true
}

function floor(): string {
  const m = /^>=(\d+\.\d+\.\d+)$/.exec(manifest.engines?.orca ?? '')
  assert.ok(m, `engines.orca must be exactly ">=x.y.z" (Orca refuses anything else): ${manifest.engines?.orca}`)
  return m[1]
}

/** Every literal `host.call('name')` in the worker and panel sources (vendor bundles skipped). */
function hostCalls(): Set<string> {
  const found = new Set<string>()
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name)
      if (name === 'vendor' || name === 'node_modules') continue
      if (statSync(path).isDirectory()) walk(path)
      else if (/\.(m?[jt]s|tsx?)$/.test(name) && !/\.test\./.test(name)) {
        for (const m of readFileSync(path, 'utf8').matchAll(/host\.call\(\s*['"]([\w.]+)['"]/g)) found.add(m[1])
      }
    }
  }
  walk(join(ROOT, 'src'))
  walk(join(ROOT, 'panel'))
  return found
}

test('engines floor: engines.orca is a plain ">=x.y.z"', () => {
  floor()
})

test('access: exactly the read-only and own-data capabilities, never workspace:write (removed after 0.7.0)', () => {
  assert.deepEqual((manifest.capabilities ?? []).map((c) => c.kind).sort(), ['agent:read', 'settings:own', 'storage:own', 'workspace:read'])
  const actions = (manifest.contributes?.commands ?? []).map((c) => c.action).sort()
  assert.deepEqual(actions, ['sidebar.right.toggle', 'view.tasks'], 'Orca Tasks is a declarative palette command, not a worker call')
})

test('shortcut: only Mod+Shift+K for the declarative sidebar toggle (each new shortcut needs the user\'s go-ahead)', () => {
  const bindings = (manifest.contributes?.keybindings ?? []).map((k) => `${k.key} ${k.command}`)
  assert.deepEqual(bindings, ['Mod+Shift+K tram.toggleSidebar'])
  const cmd = (manifest.contributes?.commands ?? []).find((c) => c.id === 'tram.toggleSidebar')
  assert.equal(cmd?.action, 'sidebar.right.toggle', 'the shortcut must stay on a declarative command, so no TRAM code runs')
})

test('engines floor: covers every manifest feature TRAM uses', () => {
  const at = floor()
  for (const [what, since, uses] of MANIFEST_FLOORS) {
    if (uses(manifest)) assert.ok(atLeast(at, since), `engines.orca >=${at} is below ${since}, needed by ${what}`)
  }
})

test('engines floor: covers every host method TRAM calls, and each call has a recorded floor', () => {
  const at = floor()
  const calls = hostCalls()
  assert.ok(calls.size >= 4, `the host.call scan found too little: ${[...calls].join(', ')}`)
  for (const method of calls) {
    const since = HOST_FLOORS[method]
    assert.ok(since, `host.call('${method}') has no Orca floor in HOST_FLOORS: run validate with a lower floor and add it`)
    assert.ok(atLeast(at, since), `engines.orca >=${at} is below ${since}, needed by host.call('${method}')`)
  }
})

test('engines floor: the self-check lists only methods with a recorded floor, in host API order', () => {
  let last = '0.0.0'
  for (const m of [...HOST_METHODS].sort((a, b) => a.since - b.since)) {
    const since = HOST_FLOORS[m.method]
    assert.ok(since, `${m.method} (compat.ts HOST_METHODS) has no Orca floor`)
    assert.ok(atLeast(since, last), `${m.method}: host API 1.${m.since} cannot need an older Orca than a lower minor`)
    last = since
  }
})
