// tools/deps-table.mjs: lockfile parsing, shipped/build-only classification and OSV handling.
// No network: every lookup goes to a mocked fetch. Fixtures in test/fixtures/deps are synthetic;
// lodash 4.17.20 stands in for a known-vulnerable shipped package.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { collect, exitCode } from '../tools/deps-table.mjs'
import { classify, embeddedHelpers, groupPlatform, legalComments, packageOf, parseLock, shippedFromMetafile, unlocked } from '../tools/deps/lock.mjs'
import { OSV_BATCH, OSV_VULN, REGISTRY, advisoryDetails, queryOsv, registryInfo, severityOf } from '../tools/deps/osv.mjs'
import { counts, render, sameTable } from '../tools/deps/render.mjs'

const fixture = (name) => readFileSync(new URL(`./fixtures/deps/${name}`, import.meta.url), 'utf8')
const LOCK = JSON.parse(fixture('package-lock.json'))
const META = JSON.parse(fixture('metafile.json'))
const CODE = fixture('bundle-tail.js')
const COPIED = { 'icons-x': 'panel/vendor/icons.js' }

const VULNS = {
  'lodash@4.17.20': ['GHSA-35jh-r3h4-6jhm', 'GHSA-29mw-wpgm-hmr9'],
  'tool-x@3.0.0': ['GHSA-tool-0000-0000'],
}
const DETAILS = {
  'GHSA-35jh-r3h4-6jhm': { id: 'GHSA-35jh-r3h4-6jhm', summary: 'Command Injection in lodash', database_specific: { severity: 'HIGH' } },
  'GHSA-29mw-wpgm-hmr9': { id: 'GHSA-29mw-wpgm-hmr9', summary: 'ReDoS in lodash\nmore', database_specific: { severity: 'MODERATE' } },
}
const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body })

// Mock fetch: OSV batch and vulns, npm registry. `vulns` maps "name@version" to ids.
function mockFetch(vulns = VULNS, calls = []) {
  return async (url, init = {}) => {
    calls.push({ url, method: init.method ?? 'GET' })
    if (url === OSV_BATCH) {
      const { queries } = JSON.parse(init.body)
      return json({ results: queries.map((q) => {
        const ids = vulns[`${q.package.name}@${q.version}`] ?? []
        return ids.length ? { vulns: ids.map((id) => ({ id, modified: '2026-01-01T00:00:00Z' })) } : {}
      }) })
    }
    if (url.startsWith(OSV_VULN)) {
      const d = DETAILS[decodeURIComponent(url.slice(OSV_VULN.length))]
      return d ? json(d) : json({}, 404)
    }
    if (url.startsWith(REGISTRY)) {
      const [, ver] = url.slice(REGISTRY.length).match(/\/([^/]+)$/) ?? []
      return ver === 'latest' ? json({ version: '9.9.9', license: 'MIT' }) : json({ version: ver, license: 'BSD-3-Clause' })
    }
    return json({}, 404)
  }
}

test('deps: packageOf takes the last node_modules segment, scoped or not', () => {
  assert.equal(packageOf('node_modules/sigma/dist/x.js'), 'sigma')
  assert.equal(packageOf('../x/node_modules/a/node_modules/@s/b/dist/y.js'), '@s/b')
  assert.equal(packageOf('src/graph-libs.ts'), null)
  assert.equal(packageOf('node_modules/@s'), null)
})

test('deps: parseLock reads the fixture lockfile, nested and platform packages included', () => {
  const pkgs = parseLock(LOCK)
  assert.deepEqual(pkgs.map((p) => `${p.name}@${p.version}`), [
    '@scope/inner@0.1.0', '@tool/linux-x64@3.0.0', '@tool/win32-x64@3.0.0', 'graphlib-x@1.0.0',
    'icons-x@2.0.0', 'lodash@4.17.20', 'tool-x@3.0.0', 'types-x@1.1.0',
  ])
  const by = Object.fromEntries(pkgs.map((p) => [p.name, p]))
  assert.equal(by['@tool/linux-x64'].platform, true)
  assert.equal(by['tool-x'].dev, true)
  assert.equal(by['graphlib-x'].license, 'MIT')
  assert.equal(by.lodash.license, null)
  assert.throws(() => parseLock({ lockfileVersion: 1, dependencies: {} }), /lockfileVersion 2\+/)
})

test('deps: metafile bytes decide shipped; copied packages ship; the rest is build-only', () => {
  const pkgs = parseLock(LOCK)
  const bytes = shippedFromMetafile(META)
  assert.deepEqual([...bytes].sort(), [['@scope/inner', 60], ['graphlib-x', 500], ['lodash', 300]])
  const rows = Object.fromEntries(classify(pkgs, bytes, COPIED).map((r) => [r.name, r]))
  assert.equal(rows.lodash.shipped, true)
  assert.match(rows.lodash.where, /graph-libs\.js \(300 B\)/)
  assert.deepEqual([rows['icons-x'].shipped, rows['icons-x'].where], [true, 'panel/vendor/icons.js'])
  assert.deepEqual([rows['types-x'].shipped, rows['tool-x'].shipped], [false, false])
  assert.equal(rows['tool-x'].where, 'build (dev)')
  assert.deepEqual(unlocked(pkgs, new Map([...bytes, ['ghost', 5]])), ['ghost'])
})

test('deps: platform binaries of one scope and version share a row', () => {
  const rows = groupPlatform(classify(parseLock(LOCK), new Map(), COPIED))
  const tool = rows.find((r) => r.name === '@tool/*')
  assert.deepEqual(tool.members, ['@tool/linux-x64', '@tool/win32-x64'])
  assert.equal(rows.filter((r) => r.name.startsWith('@tool/')).length, 1)
})

test('deps: legal comments reveal the inlined regenerator-runtime helper and its host', () => {
  const groups = legalComments(CODE)
  assert.equal(groups.length, 2)
  assert.deepEqual(groups[1].files, ['lodash/lodash.js'])
  assert.deepEqual(embeddedHelpers(CODE), [{ name: 'regenerator-runtime', license: 'MIT', note: 'Babel helper', in: ['graphlib-x'] }])
  assert.deepEqual(embeddedHelpers('var a=1'), [])
})

test('deps: OSV querybatch results map back to name@version; details and links', async () => {
  const calls = []
  const byKey = await queryOsv([{ name: 'lodash', version: '4.17.20' }, { name: 'events', version: '3.3.0' }], mockFetch(VULNS, calls))
  assert.deepEqual(byKey.get('lodash@4.17.20'), VULNS['lodash@4.17.20'])
  assert.deepEqual(byKey.get('events@3.3.0'), [])
  assert.deepEqual(calls.map((c) => c.method), ['POST'])
  const details = await advisoryDetails([...VULNS['lodash@4.17.20'], 'GHSA-gone-0000-0000'], mockFetch())
  assert.deepEqual(details.get('GHSA-29mw-wpgm-hmr9'), {
    id: 'GHSA-29mw-wpgm-hmr9', summary: 'ReDoS in lodash', severity: 'MODERATE', url: 'https://osv.dev/vulnerability/GHSA-29mw-wpgm-hmr9',
  })
  assert.equal(details.get('GHSA-gone-0000-0000').summary, '')
  assert.equal(severityOf({ severity: [{ type: 'CVSS_V3', score: 'CVSS:3.1/AV:N' }] }), 'CVSS:3.1/AV:N')
})

test('deps: OSV paging, short results and HTTP errors', async () => {
  let n = 0
  const paged = async (url, init) => {
    const q = JSON.parse(init.body).queries[0]
    n++
    return json({ results: [q.page_token ? { vulns: [{ id: 'B' }] } : { vulns: [{ id: 'A' }], next_page_token: 't1' }] })
  }
  assert.deepEqual((await queryOsv([{ name: 'x', version: '1' }], paged)).get('x@1'), ['A', 'B'])
  assert.equal(n, 2)
  await assert.rejects(queryOsv([{ name: 'x', version: '1' }], async () => json({ results: [] })), /0 results for 1/)
  await assert.rejects(queryOsv([{ name: 'x', version: '1' }], async () => json({}, 503)), /HTTP 503/)
})

test('deps: registryInfo gives latest and the locked licence; errors are nulls', async () => {
  assert.deepEqual(await registryInfo('@s/b', '1.0.0', mockFetch()), { latest: '9.9.9', license: 'BSD-3-Clause' })
  assert.deepEqual(await registryInfo('x', '1.0.0', async () => json({}, 404)), { latest: null, license: null })
})

test('deps: a vulnerable shipped package fails; a build-only advisory only warns', async () => {
  const notices = 'graphlib-x 1.0.0\nlodash 4.17.20\n'
  const report = await collect({ lock: LOCK, metafile: META, code: CODE, notices, copied: COPIED, fetchFn: mockFetch() })
  const c = counts(report)
  assert.deepEqual([c.shippedAdvisories, c.buildAdvisories], [2, 1])
  assert.equal(exitCode(report), 1)
  assert.deepEqual(c.missingNotices.sort(), ['@scope/inner', 'icons-x'])
  const md = render(report, '2026-12-12')
  assert.match(md, /\[GHSA-35jh-r3h4-6jhm\]\(https:\/\/osv\.dev\/vulnerability\/GHSA-35jh-r3h4-6jhm\) HIGH: Command Injection/)
  assert.match(md, /regenerator-runtime \(Babel helper\) \| graphlib-x \| MIT \| none \(no package\) \| not checkable/)
  assert.match(md, /@tool\/\* \(2 platform binaries\)/)

  const clean = await collect({ lock: LOCK, metafile: META, code: CODE, notices, fetchFn: mockFetch({ 'tool-x@3.0.0': ['GHSA-tool-0000-0000'] }) })
  assert.equal(exitCode(clean), 0)
  assert.equal(counts(clean).buildAdvisories, 1)
})

test('deps: a rendering that differs only in its date counts as unchanged', async () => {
  const report = await collect({ lock: LOCK, metafile: META, code: CODE, fetchFn: mockFetch({}) })
  assert.equal(sameTable(render(report, '2026-01-01'), render(report, '2026-12-12')), true)
  report.rows[0].latest = '0.0.1'
  assert.equal(sameTable(render(report, '2026-01-01'), render({ ...report, rows: [] }, '2026-01-01')), false)
  assert.equal(sameTable(null, render(report, '2026-01-01')), false)
})
