// Network lookups for tools/deps-table.mjs: OSV.dev advisories and npm registry metadata.
// Every function takes the fetch to use, so tests pass a mock and never touch the network.

export const OSV_BATCH = 'https://api.osv.dev/v1/querybatch'
export const OSV_VULN = 'https://api.osv.dev/v1/vulns/'
export const REGISTRY = 'https://registry.npmjs.org/'
const HEADERS = { 'user-agent': 'tram-kit-deps-table', accept: 'application/json' }

export const advisoryUrl = (id) => `https://osv.dev/vulnerability/${encodeURIComponent(id)}`

async function getJson(fetchFn, url, init = {}) {
  const res = await fetchFn(url, { ...init, headers: { ...HEADERS, ...(init.headers ?? {}) } })
  if (!res.ok) throw new Error(`${init.method ?? 'GET'} ${url}: HTTP ${res.status}`)
  return res.json()
}

// [{ name, version }] -> Map("name@version" -> [advisory id]). One querybatch call (OSV takes
// up to 1000 queries); follows a result's next_page_token if OSV pages it.
export async function queryOsv(pkgs, fetchFn = fetch) {
  const out = new Map()
  let pending = pkgs.map((p) => ({ key: `${p.name}@${p.version}`, query: { package: { name: p.name, ecosystem: 'npm' }, version: p.version } }))
  for (let round = 0; pending.length && round < 10; round++) {
    const body = JSON.stringify({ queries: pending.map((p) => p.query) })
    const data = await getJson(fetchFn, OSV_BATCH, { method: 'POST', body, headers: { 'content-type': 'application/json' } })
    const results = data.results ?? []
    if (results.length !== pending.length) throw new Error(`OSV returned ${results.length} results for ${pending.length} queries`)
    const next = []
    results.forEach((r, i) => {
      const { key, query } = pending[i]
      const ids = out.get(key) ?? []
      for (const v of r.vulns ?? []) if (!ids.includes(v.id)) ids.push(v.id)
      out.set(key, ids)
      if (r.next_page_token) next.push({ key, query: { ...query, page_token: r.next_page_token } })
    })
    pending = next
  }
  return out
}

// Highest severity word an OSV record gives (GHSA's database_specific.severity), else null.
export function severityOf(vuln) {
  const word = vuln?.database_specific?.severity
  if (typeof word === 'string' && word) return word.toUpperCase()
  const score = vuln?.severity?.find((s) => s.type?.startsWith('CVSS'))?.score
  return score ? score : null
}

// Advisory ids -> Map(id -> { id, summary, severity, url }). A failed detail lookup keeps the id.
export async function advisoryDetails(ids, fetchFn = fetch) {
  const out = new Map()
  for (const id of [...new Set(ids)].sort()) {
    let summary = ''
    let severity = null
    try {
      const v = await getJson(fetchFn, OSV_VULN + encodeURIComponent(id))
      summary = (v.summary ?? v.details ?? '').split('\n')[0].slice(0, 120)
      severity = severityOf(v)
    } catch { /* keep the bare id and link */ }
    out.set(id, { id, summary, severity, url: advisoryUrl(id) })
  }
  return out
}

const encodeName = (name) => name.startsWith('@') ? `@${encodeURIComponent(name.slice(1))}` : encodeURIComponent(name)

// npm registry: latest version and the locked version's licence. Errors come back as nulls.
export async function registryInfo(name, version, fetchFn = fetch) {
  const base = REGISTRY + encodeName(name)
  const [latest, locked] = await Promise.all([
    getJson(fetchFn, `${base}/latest`).catch(() => null),
    getJson(fetchFn, `${base}/${encodeURIComponent(version)}`).catch(() => null),
  ])
  const license = locked?.license ?? latest?.license ?? null
  return { latest: latest?.version ?? null, license: typeof license === 'string' ? license : license?.type ?? null }
}
