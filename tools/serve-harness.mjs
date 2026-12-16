// Serves the graph panel with dev/mock-orca.js injected, for checking it in a browser without
// Orca. Local only (127.0.0.1). The data file and vault are arguments, never committed.
// Usage: node tools/serve-harness.mjs [--data graph.json] [--vault /path/to/vault] [--port 0]
// Then open http://127.0.0.1:<port>/panel/tram/index.html?theme=dark
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const arg = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`)
  return at > 0 ? process.argv[at + 1] : fallback
}
const data = resolve(arg('data', join(root, 'test/fixtures/graph.json')))
const vault = arg('vault', '')
const port = Number(arg('port', '0'))
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' }

const inside = (base, rel) => {
  const full = resolve(base, rel)
  return full.startsWith(resolve(base) + sep) ? full : null
}

/**
 * The worker's theme upload and import (src/worker/theme-upload.ts, theme-import.ts), bundled with
 * esbuild, so the harness's "Add theme…" runs the real zip checks. Storage lives in the browser:
 * each request brings the current list and gets the new one back.
 */
let themeWorker = null
async function loadThemeWorker() {
  const { depsRequire } = await import(pathToFileURL(join(root, 'build/deps.mjs')).href)
  const esbuild = depsRequire()('esbuild')
  const out = await esbuild.build({
    stdin: { contents: "export { ThemeImporter } from './src/worker/theme-import'\nexport { ThemeUploads } from './src/worker/theme-upload'", resolveDir: root, loader: 'ts' },
    bundle: true, write: false, platform: 'node', format: 'esm', target: 'node20', logLevel: 'silent'
  })
  const { ThemeImporter, ThemeUploads } = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].contents).toString('base64')}`)
  const store = new Map()
  const importer = new ThemeImporter({
    storage: { get: async (k) => store.get(k) ?? null, set: async (k, v) => { store.set(k, v) } },
    settings: { get: async () => ({}) }, post() {}, log: (m) => console.log(m)
  })
  return { store, uploads: new ThemeUploads(importer) }
}

/** src/worker/demo.ts (and demo-brief.ts) bundled for the browser, so the harness's demo mode shows the worker's own demo graph, notes and briefs. */
let demoModule = null
async function loadDemoModule() {
  const { depsRequire } = await import(pathToFileURL(join(root, 'build/deps.mjs')).href)
  const out = await depsRequire()('esbuild').build({
    stdin: { contents: "export * from './demo'\nexport { demoBrief } from './demo-brief'\n", resolveDir: join(root, 'src/worker'), loader: 'ts' },
    bundle: true, write: false, platform: 'browser', format: 'esm', target: 'es2022', logLevel: 'silent'
  })
  return Buffer.from(out.outputFiles[0].contents)
}

async function themeAdd(req) {
  let body = ''
  for await (const chunk of req) body += chunk
  const { input, list } = JSON.parse(body)
  themeWorker ??= await loadThemeWorker()
  themeWorker.store.set('themes.imported', { list: Array.isArray(list) ? list : [] })
  try {
    return { result: await themeWorker.uploads.add(input), list: themeWorker.store.get('themes.imported').list }
  } catch (error) {
    return { error: error.message }
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1')
  try {
    if (url.pathname === '/theme-add' && req.method === 'POST') {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(await themeAdd(req)))
      return
    }
    if (url.pathname === '/demo.js') {
      demoModule ??= await loadDemoModule()
      res.writeHead(200, { 'content-type': 'text/javascript' }).end(demoModule)
      return
    }
    if (url.pathname === '/data.json') {
      res.writeHead(200, { 'content-type': 'application/json' }).end(await readFile(data))
      return
    }
    if (url.pathname === '/note') {
      const file = vault ? inside(vault, url.searchParams.get('path') ?? '') : null
      if (!file) throw new Error('no vault')
      const text = (await readFile(file, 'utf8')).replace(/^---\n[\s\S]*?\n---\n/, '')
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }).end(text)
      return
    }
    const file = inside(root, `.${decodeURIComponent(url.pathname)}`)
    if (!file) throw new Error('outside')
    let body = await readFile(file)
    if (url.pathname === '/panel/tram/index.html') {
      body = body.toString().replace('<head>', '<head><script src="/dev/mock-orca.js"></script>')
    }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body)
  } catch {
    res.writeHead(404).end('not found')
  }
})
server.listen(port, '127.0.0.1', () => {
  console.log(`http://127.0.0.1:${server.address().port}/panel/tram/index.html?theme=dark`)
})
