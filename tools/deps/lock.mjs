// Lockfile and bundle analysis for tools/deps-table.mjs: which locked npm packages ship in
// panel/vendor and which are build-only. Pure functions, no network, no file access.

// Packages whose files ship without going through the esbuild bundle (build/build.mjs copies
// their content into panel/vendor). Keyed by package name, value: where it ships.
export const COPIED = { 'lucide-static': 'panel/vendor/icons.js' }

// Code inlined into a shipped package's dist without a package of its own, so neither the
// lockfile nor OSV knows about it. Found through esbuild's legal comments.
export const EMBEDDED = [
  { name: 'regenerator-runtime', pattern: /regenerator-runtime/, license: 'MIT', note: 'Babel helper' },
]

// Package name from a lockfile key or a bundle input path: the part after the last
// node_modules/ ("node_modules/a/node_modules/@s/b/x.js" -> "@s/b").
export function packageOf(path) {
  const i = path.lastIndexOf('node_modules/')
  if (i < 0) return null
  const parts = path.slice(i + 'node_modules/'.length).split('/')
  if (!parts[0]) return null
  return parts[0].startsWith('@') ? (parts[1] ? `${parts[0]}/${parts[1]}` : null) : parts[0]
}

// package-lock.json (lockfileVersion 2 or 3) -> one entry per installed package.
export function parseLock(lock) {
  if (!lock || typeof lock.packages !== 'object') throw new Error('package-lock.json has no "packages" (lockfileVersion 2+ needed)')
  const out = []
  for (const [key, meta] of Object.entries(lock.packages)) {
    if (!key) continue
    const name = meta.name ?? packageOf(key)
    if (!name || !meta.version || meta.link) continue
    out.push({
      name, version: meta.version, license: meta.license ?? null, dev: Boolean(meta.dev),
      platform: Boolean(meta.optional && (meta.os || meta.cpu)), path: key,
    })
  }
  return out.sort((a, b) => byCodePoint(a.name, b.name) || byCodePoint(a.version, b.version))
}

// The same order on every machine (localeCompare follows the system locale: in Lithuanian, y sorts
// right after i), so docs/dependencies.md does not change with who regenerates it.
const byCodePoint = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

// esbuild metafile -> Map(package name -> bytes it contributes to the output).
export function shippedFromMetafile(metafile) {
  const bytes = new Map()
  for (const output of Object.values(metafile?.outputs ?? {})) {
    for (const [input, info] of Object.entries(output.inputs ?? {})) {
      const name = packageOf(input)
      if (!name || !info.bytesInOutput) continue
      bytes.set(name, (bytes.get(name) ?? 0) + info.bytesInOutput)
    }
  }
  return bytes
}

// The "Bundled license information" block esbuild writes with legalComments: "eof" ->
// [{ files: [...input paths], text }]. Entries are separated by blank lines: the file paths
// (each ending in ":") come first, then the comment, which may span several lines.
export function legalComments(code) {
  const at = code.lastIndexOf('Bundled license information:')
  if (at < 0) return []
  const body = code.slice(at).split('\n').slice(1).join('\n').replace(/\*\/\s*$/, '')
  const groups = []
  for (const para of body.split(/\n\s*\n/)) {
    const lines = para.split('\n').map((l) => l.trim()).filter(Boolean)
    const files = []
    while (lines.length && lines[0].endsWith(':') && !/^[(*]/.test(lines[0])) files.push(lines.shift().slice(0, -1))
    if (files.length && lines.length) groups.push({ files, text: lines.join('\n') })
  }
  return groups
}

// Helpers from EMBEDDED that the bundle carries -> [{ name, license, note, in: [packages] }].
export function embeddedHelpers(code, known = EMBEDDED) {
  const comments = legalComments(code)
  const found = []
  for (const helper of known) {
    const hosts = new Set()
    for (const c of comments) if (helper.pattern.test(c.text)) c.files.forEach((f) => hosts.add(packageOf(`node_modules/${f}`) ?? f))
    if (hosts.size) found.push({ name: helper.name, license: helper.license, note: helper.note, in: [...hosts].sort() })
  }
  return found
}

// Marks each locked package shipped (bundled or copied) or build-only.
export function classify(pkgs, shippedBytes, copied = COPIED) {
  return pkgs.map((p) => {
    if (shippedBytes.has(p.name)) return { ...p, shipped: true, where: `graph-libs.js (${shippedBytes.get(p.name)} B)` }
    if (copied[p.name]) return { ...p, shipped: true, where: copied[p.name] }
    return { ...p, shipped: false, where: p.dev ? 'build (dev)' : 'build (types or unused)' }
  })
}

// Bundled packages that the lockfile does not list (would mean the bundle and lock disagree).
export function unlocked(pkgs, shippedBytes) {
  const names = new Set(pkgs.map((p) => p.name))
  return [...shippedBytes.keys()].filter((n) => !names.has(n)).sort()
}

// Folds platform binaries of one scope and version ("@esbuild/linux-x64" ...) into one row each,
// keeping the member names for the advisory lookup.
export function groupPlatform(rows) {
  const out = []
  const groups = new Map()
  for (const r of rows) {
    if (!r.platform) { out.push(r); continue }
    const scope = r.name.includes('/') ? r.name.split('/')[0] : r.name
    const key = `${scope}@${r.version}`
    if (!groups.has(key)) {
      const g = { ...r, name: `${scope}/*`, members: [] }
      groups.set(key, g)
      out.push(g)
    }
    groups.get(key).members.push(r.name)
  }
  return out
}
