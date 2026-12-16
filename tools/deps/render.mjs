// Markdown for docs/dependencies.md (tools/deps-table.mjs). Pure functions.

const npmLink = (name, version) => `[${name}](https://www.npmjs.com/package/${name}/v/${version})`
const cell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ')

export function latestCell(row) {
  if (!row.latest) return '?'
  return row.latest === row.version ? row.latest : `**${row.latest}** (newer)`
}

export function advisoryCell(list) {
  if (!list?.length) return 'none'
  return list.map((a) => {
    const sev = a.severity ? ` ${a.severity}` : ''
    const sum = a.summary ? `: ${cell(a.summary)}` : ''
    return `[${a.id}](${a.url})${sev}${sum}`
  }).join('<br>')
}

const nameCell = (r) => (r.members ? `${cell(r.name)} (${r.members.length} platform binaries)` : npmLink(r.name, r.version))

function shippedTable(rows) {
  const lines = ['| Package | Locked | Latest | Licence | Ships in | Notices | Advisories |', '| --- | --- | --- | --- | --- | --- | --- |']
  for (const r of rows) {
    lines.push(`| ${nameCell(r)} | ${r.version} | ${latestCell(r)} | ${cell(r.license ?? '?')} | ${cell(r.where)} | ${r.notice ? 'yes' : '**missing**'} | ${advisoryCell(r.advisories)} |`)
  }
  return lines
}

function helperTable(helpers) {
  const lines = ['| Code | Inlined in | Licence | Version | Advisories |', '| --- | --- | --- | --- | --- |']
  for (const h of helpers) {
    lines.push(`| ${cell(h.name)} (${cell(h.note)}) | ${h.in.map(cell).join(', ')} | ${cell(h.license)} | none (no package) | not checkable |`)
  }
  return lines
}

function buildTable(rows) {
  const lines = ['| Package | Locked | Latest | Licence | Used for | Advisories |', '| --- | --- | --- | --- | --- | --- |']
  for (const r of rows) {
    lines.push(`| ${nameCell(r)} | ${r.version} | ${latestCell(r)} | ${cell(r.license ?? '?')} | ${cell(r.where)} | ${advisoryCell(r.advisories)} |`)
  }
  return lines
}

export function counts(report) {
  const shipped = report.rows.filter((r) => r.shipped)
  const build = report.rows.filter((r) => !r.shipped)
  const n = (rows) => rows.reduce((s, r) => s + (r.advisories?.length ?? 0), 0)
  return {
    shipped: shipped.length, build: build.length, helpers: report.helpers.length,
    shippedAdvisories: n(shipped), buildAdvisories: n(build),
    outdated: report.rows.filter((r) => r.latest && r.latest !== r.version).length,
    missingNotices: shipped.filter((r) => !r.notice).map((r) => r.name),
  }
}

export const DATE_LINE = /^Generated on \d{4}-\d{2}-\d{2} /m

export function render(report, date) {
  const c = counts(report)
  return [
    '# Dependencies',
    '',
    `Generated on ${date} by \`node tools/deps-table.mjs\` from \`build/package-lock.json\`. Do not edit by hand.`,
    '',
    `**Summary:** ${c.shipped} shipped packages, ${c.helpers} shipped inlined helper(s), ${c.build} build-only rows; ` +
      `${c.shippedAdvisories} advisories in shipped code, ${c.buildAdvisories} in build-only; ${c.outdated} with a newer npm release.`,
    '',
    '**Legend.** *Shipped*: code that reaches Orca in `panel/vendor/` — bundled into `graph-libs.js` (from the esbuild',
    'metafile of `build/bundle-options.mjs`) or copied by `build/build.mjs` (Lucide SVGs in `icons.js`). An advisory on a',
    'shipped package fails the check. *Build-only*: build and type-check tools; they never ship, so their advisories are',
    'warnings. *Latest*: newest version on npm (bold when newer than the lock). *Notices*: whether',
    '`panel/vendor/THIRD_PARTY_NOTICES.txt` names the package and locked version. *Advisories*: [OSV.dev](https://osv.dev)',
    '(npm ecosystem) for the locked version. Platform binaries of one scope and version share a row.',
    '',
    '## Shipped',
    '',
    ...shippedTable(report.rows.filter((r) => r.shipped)),
    '',
    '## Shipped, not in the lockfile',
    '',
    'Inlined into a shipped package\'s own dist, so no lockfile entry, no version and no advisory lookup.',
    '',
    ...(report.helpers.length ? helperTable(report.helpers) : ['None found.']),
    '',
    '## Build-only',
    '',
    ...buildTable(report.rows.filter((r) => !r.shipped)),
    '',
  ].join('\n')
}

// True when two renderings differ only in the generated-on date.
export function sameTable(a, b) {
  const strip = (s) => (s ?? '').replace(DATE_LINE, 'Generated on DATE ')
  return strip(a) === strip(b)
}
