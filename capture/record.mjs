// Records the harness story as lossless PNG frames via CDP screencast. Usage: node record.mjs <outdir> <url> [story.js]
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
const require = createRequire(process.env.PLAYWRIGHT_DIR ? `${process.env.PLAYWRIGHT_DIR}/package.json` : import.meta.url)
const { chromium } = require('playwright-core')
const [out, url, storyFile, colorScheme = 'dark', setup = ''] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const ctx = await browser.newContext({ viewport: { width: 960, height: 620 }, deviceScaleFactor: 1, colorScheme })
const page = await ctx.newPage()
const errors = []
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
page.on('pageerror', (e) => errors.push(String(e)))
await page.goto(url)
await page.waitForFunction(() => window.__tram?.state?.nodes?.length > 0)
await page.evaluate(() => { localStorage.setItem('tram:layout.split', JSON.stringify({ top: 0.36, tree: 0.5 })) })
await page.reload()
await page.waitForFunction(() => window.__tram?.state?.nodes?.length > 0)
await page.evaluate(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const realm = (r) => document.querySelector(`[data-key^="realm-${r}-"]`)
  for (const r of ['beta', 'global']) realm(r).querySelector('input[type=checkbox]').click()
  await sleep(200)
  const keys = window.__tram.state.nodes.filter((n) => ['Realm alpha', 'Weather app', 'W02 Offline mode'].includes(n.title)).map((n) => n.key)
  localStorage.setItem('tram:tree.expanded', JSON.stringify(keys))
})
if (process.env.PRE) await page.evaluate(process.env.PRE)
await page.reload()
await page.waitForFunction(() => window.__tram?.state?.nodes?.length > 0)
if (setup) await page.evaluate(setup)
await page.evaluate(() => window.__setContext({ agents: { 'sess-alpha-0': 'working', 'sess-alpha-1': 'working' } }))
await page.waitForTimeout(3500)
if (!storyFile) { await page.screenshot({ path: `${out}/shot.png` }); console.log(JSON.stringify(errors)); await browser.close(); process.exit(0) }
const cdp = await ctx.newCDPSession(page)
const frames = []
cdp.on('Page.screencastFrame', async (f) => {
  frames.push({ t: f.metadata.timestamp, data: f.data })
  await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {})
})
await cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1, maxWidth: 960, maxHeight: 620 })
await page.waitForTimeout(300)
const story = readFileSync(storyFile, 'utf8')
console.log(await page.evaluate(`(${story})()`))
await page.waitForTimeout(300)
await cdp.send('Page.stopScreencast')
const lines = []
frames.forEach((f, i) => {
  writeFileSync(`${out}/${String(i).padStart(4, '0')}.png`, Buffer.from(f.data, 'base64'))
  const next = frames[i + 1]?.t ?? f.t + 0.1
  lines.push(`file '${String(i).padStart(4, '0')}.png'`, `duration ${Math.max(0.01, next - f.t).toFixed(3)}`)
})
lines.push(`file '${String(frames.length - 1).padStart(4, '0')}.png'`)
writeFileSync(`${out}/list.txt`, lines.join('\n') + '\n')
console.log(frames.length, 'frames', (frames.at(-1).t - frames[0].t).toFixed(1), 's', JSON.stringify(errors.filter((e) => !/WebGL|GPU stall/.test(e))))
await browser.close()
