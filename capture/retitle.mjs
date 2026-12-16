// Re-titles the synthetic fixture with readable, fictional titles and writes a synthetic vault.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
const [src, out, vault] = process.argv.slice(2)
const d = JSON.parse(readFileSync(src, 'utf8'))
const P = {
  alpha: { project: 'Weather app', waves: ['W00 Project setup', 'W01 Forecast data', 'W02 Offline mode'],
    tasks: [['SETUP REPO', 'scaffold the app and CI'], ['API CLIENT', 'fetch forecasts from the open API'], ['CACHE LAYER', 'store the last forecast'], ['UNITS TOGGLE', 'Celsius and Fahrenheit'], ['CITY SEARCH', 'search box for cities'], ['HOURLY CHART', 'hourly temperature chart'], ['RAIN ALERTS', 'notify before rain'], ['DARK MODE', 'follow the system theme'], ['SYNC QUEUE', 'queue edits while offline'], ['ICON SET', 'weather icons in SVG'], ['MAP VIEW', 'radar map tiles'], ['A11Y PASS', 'labels and contrast check'], ['RELEASE 1.0', 'store listing and notes'], ['WIDGET', 'home screen widget'], ['OFFLINE BANNER', 'show when data is stale'], ['RETRY POLICY', 'back off on API errors']],
    trunks: ['Architecture', 'UI conventions', 'Data sources'] },
  beta: { project: 'Recipe site', waves: ['W00 Content model', 'W01 Search', 'W02 Meal planner'],
    tasks: [['RECIPE SCHEMA', 'fields for a recipe'], ['IMPORT TOOL', 'import recipes from Markdown'], ['TAG PAGES', 'one page per tag'], ['FULL TEXT', 'search titles and steps'], ['FILTERS', 'diet and time filters'], ['PHOTO PIPELINE', 'resize and compress photos'], ['PLANNER GRID', 'week grid for meals'], ['SHOPPING LIST', 'list from a week plan'], ['PORTIONS', 'scale ingredients'], ['PRINT VIEW', 'printable recipe card'], ['RSS FEED', 'feed of new recipes'], ['SITEMAP', 'sitemap and meta tags'], ['NUTRITION', 'per-portion nutrition'], ['DEPLOY', 'static hosting and preview builds'], ['FAVOURITES', 'save recipes locally'], ['TIMERS', 'step timers in the cook view']],
    trunks: ['Content rules', 'Build and deploy', 'Search tuning'] },
  global: { trunks: ['Working style', 'Tools', 'Review checklist'] }
}
const BRANCHES = ['Decisions', 'Conventions', 'Known issues', 'Testing', 'Performance', 'Release notes', 'Accessibility', 'Dependencies', 'Gotchas']
const FACTS = ['Use ISO dates in every stored record', 'Keep components under 200 lines', 'Run the linter before each commit', 'Cache responses for ten minutes', 'Prefer CSS variables for colours', 'Snapshot tests live next to the code', 'The API rate limit is 60 calls a minute', 'Images are served as WebP with a PNG fallback', 'Release branches are cut on Mondays', 'Feature flags default to off', 'Never block the UI thread on network calls', 'Log errors with a short code', 'Translations are loaded on demand', 'Use relative units for text sizes', 'Every form field needs a visible label', 'Retry failed requests three times', 'Store secrets only in the system keychain', 'Keep the bundle under 300 KB', 'Measure contrast at 4.5:1 for text', 'Name branches after the task codename', 'Write the changelog entry with the change', 'Pin tool versions in CI', 'Prefer small pull requests', 'Ask before adding a dependency', 'Document public functions', 'Use one fixture per test file', 'Check reduced motion before animating', 'Dates are shown in the local time zone', 'Units follow the device locale', 'Search results are ranked by title first', 'Keep API keys out of the repo', 'Show a spinner after 300 ms, not before', 'Every chart needs a text summary', 'Round temperatures to whole degrees', 'Use the city id, not the name, as key', 'Offline data older than a day is marked stale', 'Prefer system fonts', 'Error messages say what to do next', 'Keep one source of truth for settings', 'Test on a slow 3G profile', 'Group imports by origin', 'Avoid modal dialogs for confirmations', 'Use semantic HTML before ARIA', 'Icons always come with a text label', 'Batch writes to local storage', 'Migrations run before the app starts', 'Lazy load the map view', 'Times use the 24-hour clock in tests', 'A failed sync never deletes local edits', 'Keep focus visible on every control', 'Prefer composition over inheritance', 'Review screenshots in light and dark', 'Avoid nested ternaries', 'One feature flag per experiment', 'Delete dead code in the same pull request', 'Document every environment variable', 'Release notes are written for users', 'Benchmarks run on the same machine', 'Use stable sort for lists users see', 'Debounce search input by 150 ms']
const SUBS = ['P probe the approach', 'B1 build the core', 'B2 build the UI', 'V verify in the browser', 'R review and merge']
let ti = { alpha: 0, beta: 0 }, wi = { alpha: 0, beta: 0 }, tr = { alpha: 0, beta: 0, global: 0 }, fi = 0, bi = 0
for (const n of d.nodes) {
  const r = n.realm
  if (n.kind === 'project') n.title = P[r].project
  else if (n.kind === 'wave') n.title = P[r].waves[wi[r]++ % 3]
  else if (n.kind === 'task' && n.role === 'branch') { const [c, t] = P[r].tasks[ti[r]++ % P[r].tasks.length]; n.title = `${c} - ${t}` }
  else if (n.kind === 'task') { const par = d.nodes.find((x) => x.key === n.tree_parent); const code = (par?.title ?? '').split(' - ')[0].toLowerCase(); n.title = `${SUBS[(n.order ?? 0) % SUBS.length].split(' ')[0]} ${code}: ${SUBS[(n.order ?? 0) % SUBS.length].split(' ').slice(1).join(' ')}` }
  else if (n.kind === 'trunk') n.title = P[r].trunks[tr[r]++ % 3]
  else if (n.kind === 'branch') n.title = BRANCHES[bi++ % BRANCHES.length]
  else if (n.kind === 'fact') n.title = FACTS[fi++ % FACTS.length]
  else if (n.kind === 'summary') n.title = `Summary: ${BRANCHES[bi % BRANCHES.length].toLowerCase()}`
  else if (n.kind === 'realm') n.title = `Realm ${r}`
}
writeFileSync(out, JSON.stringify(d))
const byKey = new Map(d.nodes.map((n) => [n.key, n]))
for (const n of d.nodes) {
  const parent = byKey.get(n.tree_parent)
  const link = parent ? `[[${parent.key}|${parent.title}]]` : ''
  let body = `# ${n.title}\n\n`
  if (n.kind === 'task') body += `**Deliverable:** ${n.title.split(' - ').pop()}, with tests.\n\n**Acceptance:** works in light and dark, no console errors.\n\nPart of ${link}.\n\n## Progress\n\n- Plan agreed, first draft in review.\n`
  else if (n.kind === 'fact') body += `${n.title}.\n\n**Why:** it kept coming up in reviews.\n\n**How to apply:** follow it in new code; see ${link}.\n`
  else body += `Synthetic demo note. Parent: ${link || 'none'}.\n`
  const file = join(vault, n.path)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, `---\nid: demo\n---\n${body}`)
}
console.log('ok', d.nodes.length)
// The task the hero GIF adds live (story.js) gets a note too.
const extra = join(vault, 'Projects/Project alpha/W02/_tasks/task-new.md')
mkdirSync(dirname(extra), { recursive: true })
writeFileSync(extra, '---\nid: demo\n---\n# OFFLINE BANNER - show when data is stale\n\n**Deliverable:** a banner over the forecast when the cached data is older than a day.\n\n**Acceptance:** shows offline, hides on the next good sync, readable in light and dark.\n\nPart of [[pm:wavealpha2dutcav|W02 Offline mode]].\n')
