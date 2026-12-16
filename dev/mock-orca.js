// Browser harness only (never loaded by Orca): a stand-in for Orca's frame bridge (`window.orca`)
// that answers the TRAM panel's worker requests from /data.json, served by
// tools/serve-harness.mjs. Query: ?theme=light|dark, ?motion=, ?textSize=orca|editor|90…150,
// ?contrast=off|on|auto, ?editorFont=<px> (Orca's editor font size for Follow editor font),
// ?split=route|live|both|host|host-none (a vault-split warning; __setSplit changes it; host*: with a 1.1 export),
// ?workspaces=0 (Orca has placed no fixture agent, so no task shows a workspace name), ?lease=on|off|unknown (Long-tool lease line),
// ?setup=none|empty|badtm|nossh (TaskMem not found, an empty vault, a refused tm, the SSH button with no SSH host), ?brief=fail (Copy brief fails),
// ?clipboard=fail (the clipboard refuses), ?health=clean (no memory problems), ?agents=ready|steps|failed (agent setup checks). Demo mode (src/worker/demo.ts via /demo.js)
// is remembered in localStorage `tram:demo.on`, like the worker's storage.
// A vault button shows the switch notice ("Switched to … · Undo"); window.__switches lists the switches, __setSource(mode) plays Settings.
;(() => {
  const params = new URLSearchParams(location.search)
  const theme = params.get('theme') === 'light' ? 'light' : 'dark'
  const vars = theme === 'light'
    ? { '--orca-background': '#ffffff', '--orca-foreground': '#1f2328', '--orca-card': '#f6f8fa', '--orca-border': '#d0d7de', '--orca-accent': '#eaeef2', '--orca-muted-foreground': '#59636e', '--orca-ring': '#0969da' }
    : { '--orca-background': '#1e1e1e', '--orca-foreground': '#e6e6e6', '--orca-card': '#252526', '--orca-border': '#3a3a3a', '--orca-accent': '#2f3540', '--orca-muted-foreground': '#9a9a9a', '--orca-ring': '#4c8dff' }
  document.documentElement.classList.add(theme)
  for (const [k, v] of Object.entries(vars)) document.documentElement.style.setProperty(k, v)

  if (params.get('clipboard') === 'fail') {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('denied')) }, configurable: true })
    document.execCommand = () => false
  }
  const PAGE = 300
  const listeners = new Map()
  // UTF-8 size of a panel message (Orca's panel bridge refuses one over 64 KiB); the vm some tests run this in has no TextEncoder.
  const messageBytes = (msg) => (typeof TextEncoder === 'function' ? new TextEncoder().encode(JSON.stringify(msg)).length : JSON.stringify(msg).length)
  let doc = null
  const loadDoc = async () => (doc ??= cleanHealth(await (await fetch('/data.json')).json()))
  // ?health=clean: the export with no memory health problems (the Health tab's all-go state).
  const cleanHealth = (d) => {
    if (params.get('health') !== 'clean') return d
    for (const n of d.nodes) delete n.health
    if (d.stats?.health) d.stats.health = { ...d.stats.health, flagged: 0, problems: 0, by_code: {}, unchecked_paths: 0 }
    return d
  }
  // ?agents=ready|steps|failed: agent setup checks (src/worker/agents.ts AgentsView) for a vault export, which has none.
  const ok = (...ids) => ids.map((id) => ({ id, status: 'ok' }))
  const seen = (h) => new Date(Date.now() - h * 3600e3).toISOString()
  const AGENTS = {
    ready: () => [{ client: 'claude-code', detected: ['cli'], last_seen: seen(1), checks: ok('mcp', 'hooks', 'skill', 'tool_lease') },
      { client: 'codex', detected: ['cli'], last_seen: seen(18), checks: ok('mcp', 'hooks', 'hook_trust', 'skill') },
      { client: 'antigravity', detected: ['config'], last_seen: seen(50), checks: ok('mcp', 'hooks', 'skill') }],
    steps: () => [AGENTS.ready()[0],
      { client: 'codex', detected: ['cli'], last_seen: seen(18), checks: [...ok('mcp', 'skill'), { id: 'hooks', status: 'missing', fix: 'codex.hooks' }, { id: 'hook_trust', status: 'missing', detail: 'untrusted', fix: 'codex.trust' }] },
      { client: 'antigravity', detected: ['config'], last_seen: null, checks: [...ok('hooks'), { id: 'mcp', status: 'outdated', detail: 'other_vault', fix: 'agy.mcp' }, { id: 'skill', status: 'unknown' }] }]
  }
  const agentsFor = () => {
    const name = params.get('agents')
    if (name === 'failed') return { agents: { os: 'linux', route: false, host: '', failed: true, list: [] } }
    return AGENTS[name] ? { agents: { os: 'linux', route: false, host: '', failed: false, list: AGENTS[name]() } } : {}
  }
  const producerOf = (d) => ({ contract: params.get('agents') ? 'tram.graph/1.4' : d.contract, taskmem: d.producer?.taskmem ?? '' })
  const demoOn = () => localStorage.getItem('tram:demo.on') === 'true'
  const demoModule = () => import('/demo.js')
  let demoDoc = null
  let demoMod = null
  const current = async () => (demoOn() ? (demoDoc ??= (demoMod = await demoModule()).demoGraph()) : loadDoc())
  const SETUPS = {
    none: { phase: 'unconfigured', message: '`tm` not found; vault not found', tmPath: '', vault: '', source: '' },
    empty: { stats: { nodes: 0, edges: 0, unresolved: 0, ms: 3 }, pages: 0, realms: [] },
    badtm: { phase: 'unconfigured', message: 'the TaskMem command must be a file named tm or taskmem: /usr/bin/python3' },
    nossh: { phase: 'unconfigured', mode: 'remote', side: 'remote', source: '', tmPath: '', vault: '', sshHost: '',
      message: 'The header\'s SSH button reads a vault on another machine over SSH (separate from Orca\'s own remote connection), and no SSH host is set. Set one below, or press the monitor button (This computer) to read the vault here.' }
  }
  // Pages as tram.page below serves them: nodes first (PAGE a page), then edges (3 * PAGE a page).
  const pageCount = (d) => Math.max(1, Math.ceil(d.nodes.length / PAGE)) + Math.ceil(d.edges.length / (PAGE * 3))
  // The worker's demo status (src/worker/controller.ts exportDemo): no paths, no host, no split; agents from the demo's producer.
  const demoStatus = (d) => ({ phase: 'ready', message: '', tmPath: '', vault: '', sshHost: '', mode: config.source, source: '',
    generated: d.generated, pages: pageCount(d), realms: d.realms, stats: d.stats, warnings: [], demo: true, toolLease: 'on',
    agents: demoMod?.agentsState(d), producer: { contract: d.contract, taskmem: 'demo' } })
  // The vault toggle: `remote` pretends the snapshot came over SSH (same data).
  const config = { source: 'auto', tmPath: '', vault: '', realms: '', sshHost: 'me@box', remoteTmPath: '/t', remoteVault: '/v' }
  const status = (d) => (demoOn() ? demoStatus(d) : {
    phase: 'ready', message: '', tmPath: '/harness/tm', vault: '/harness', mode: config.source,
    source: config.source === 'remote' ? 'remote' : 'local', sshHost: config.source === 'remote' ? config.sshHost : '',
    generated: d.generated,
    pages: pageCount(d),
    realms: d.realms, stats: d.stats, warnings: [], toolLease: params.get('lease') ?? 'unknown', ...(splitFor() ? { split: splitFor() } : {}),
    producer: producerOf(d), ...agentsFor(),
    ...(params.get('sourceChange') ? { sourceChange: 'SSH host changed at 09:05 (see the plugin log)' } : {}),
    ...(SETUPS[params.get('setup')] ?? {})
  })
  // The vault-split warning (src/worker/split.ts): ?split=<name>, or __setSplit(<name> | {level, text} | null); names: route, live, both, host, host-none.
  const shownName = () => (config.source === 'remote' ? "the SSH host's" : "this computer's")
  const SPLITS = {
    route: () => ({ level: 'notice', text: `New agents on this computer write to ${config.source === 'remote' ? "this computer's vault (tm-route mode local)" : "the SSH host's vault (tm-route mode remote)"}; this panel shows ${shownName()} vault` }),
    live: () => ({ level: 'warning', text: `1 agent in this workspace has no TaskMem session in ${shownName()} vault, which this panel shows: it writes to another vault (tm-route mode or TASKMEM_ROUTE)` })
  }
  // The agent rule's wording when the shown vault's session nodes carry host (tram.graph/1.1).
  SPLITS.host = () => ({ level: 'warning', text: `1 live agent on this computer has no TaskMem session in ${shownName()} vault, which this panel shows: it writes to another vault (tm-route mode or TASKMEM_ROUTE)` })
  SPLITS['host-none'] = () => ({ level: 'warning', text: `2 live agents on this computer have no TaskMem session in ${shownName()} vault, which this panel shows; it has no live session from this computer: they write to another vault (tm-route mode or TASKMEM_ROUTE)` })
  SPLITS.both = () => ({ level: 'warning', text: `${SPLITS.live().text}. ${SPLITS.route().text}` })
  let split = params.get('split')
  const splitFor = () => (typeof split === 'string' ? SPLITS[split]?.() ?? null : split)
  const emit = (event, payload) => (listeners.get(event) ?? []).forEach((fn) => fn(payload))
  const handlers = {
    'tram.status': async () => status(await current()),
    'tram.refresh': async () => status(await current()),
    'tram.page': async ({ page, generated }) => {
      const d = await current()
      if (generated !== d.generated) throw Object.assign(new Error('changed'), { code: 'conflict' })
      const nodePages = Math.max(1, Math.ceil(d.nodes.length / PAGE))
      const s = status(d)
      // Copies, like the JSON Orca's bridge delivers: the panel must never share objects between snapshots.
      const copy = (x) => JSON.parse(JSON.stringify(x))
      if (page < nodePages) return copy({ generated, page, pages: s.pages, nodes: d.nodes.slice(page * PAGE, (page + 1) * PAGE), edges: [] })
      const e = page - nodePages
      return copy({ generated, page, pages: s.pages, nodes: [], edges: d.edges.slice(e * PAGE * 3, (e + 1) * PAGE * 3) })
    },
    'tram.note': async ({ key }) => {
      const d = await current()
      const node = d.nodes.find((n) => n.key === key) ?? null
      if (!node) return { key, node, body: '', front: '', truncated: false, error: 'Not in the graph.' }
      if (demoOn()) return { key, node, ...(await demoModule()).demoNote(node) }
      const res = await fetch(`/note?path=${encodeURIComponent(node.path)}`)
      const body = res.ok ? await res.text() : `# ${node.title}\n\nHarness: no vault given, so this is placeholder text with a [[${node.tree_parent ?? node.key}|link to the parent]].`
      return { key, node, body, front: '', truncated: false }
    },
    // Copy brief: the demo's synthetic brief; with a vault export, a placeholder in TaskMem's layout (?brief=fail: tm's error).
    'tram.brief': async ({ key }) => {
      const d = await current()
      const node = d.nodes.find((n) => n.key === key)
      if (node?.kind !== 'task') return { key, text: '', truncated: false, error: 'Not a task in the graph.' }
      if (demoOn()) return { key, text: (await demoModule()).demoBrief(node, d), truncated: false, demo: true }
      if (params.get('brief') === 'fail') return { key, text: '', truncated: false, error: 'E_NOT_FOUND: task not found' }
      return { key, text: `# Brief: ${node.title}\n\nTask id \`${key.replace(/^pm:/, '')}\`\n\n(Harness placeholder: the worker runs tm task brief.)\n`, truncated: false }
    },
    'tram.context': async () => (demoOn() ? { ...window.__context, agents: { ...(await demoModule()).DEMO_AGENTS } } : window.__context),
    'tram.demo': async ({ on }) => {
      localStorage.setItem('tram:demo.on', JSON.stringify(on === true))
      setTimeout(async () => emit('tram.context', await handlers['tram.context']()))
      return status(await current())
    },
    // window.__compat (a CompatReport) plays an Orca that lacks something; default: all is well.
    'tram.compat': async () => window.__compat ?? { ok: true, fatal: false, host: { major: 1, minor: 10 }, problems: [], missing: [] },
    // ?motion=always|never sets the Motion setting; __setMotion(mode) changes it like Settings would.
    'tram.motion': async () => ({ motion: window.__motion }),
    // ?textSize= and ?contrast= set the display settings; __setTextSize / __setContrast change them.
    'tram.display': async () => ({ ...window.__display }),
    // Like the worker: a vault switch is logged (window.__switches, `vault switch old -> new (trigger)`) and panels hear tram.source.
    'tram.config': async (input) => {
      const { trigger, ...values } = input ?? {}
      window.__configs = [...(window.__configs ?? []), values]  // what each Save sent
      const old = config.source
      Object.assign(config, values)
      if (config.source !== old) {
        const how = trigger ? `panel ${trigger.kind}, ${trigger.trusted ? 'trusted' : 'untrusted'}` : 'not from the panel'
        window.__switches.push(`vault switch ${old} -> ${config.source} (${how})`)
        setTimeout(() => emit('tram.source', { source: config.source }))
      }
      return { ...config }
    },    // Theme packages: "Add theme…" parts go to tools/serve-harness.mjs, which runs the worker's
    // upload and import code; the list is kept in localStorage (`tram:themes.imported`).
    'tram.themeAdd': async (input) => {
      const list = JSON.parse(localStorage.getItem('tram:themes.imported') ?? '{"list":[]}').list
      const answer = await (await fetch('/theme-add', { method: 'POST', body: JSON.stringify({ input, list }) })).json()
      if (answer.error) throw Object.assign(new Error(answer.error), { code: 'action_failed' })
      if (typeof answer.result.ok === 'boolean') {
        localStorage.setItem('tram:themes.imported', JSON.stringify({ list: answer.list }))
        localStorage.setItem('tram:themes.importStatus', JSON.stringify(answer.result))
        setTimeout(() => emit('tram.themes', answer.result))
      }
      return answer.result
    },
    'tram.themeRemove': async ({ id }) => {
      const saved = JSON.parse(localStorage.getItem('tram:themes.imported') ?? '{"list":[]}')
      localStorage.setItem('tram:themes.imported', JSON.stringify({ list: saved.list.filter((t) => t.id !== id) }))
      return { ok: true }
    },
    'tram.log': async ({ message }) => {
      console.warn('[tram.log]', message)
      return { ok: true }
    }
  }
  // The worker's view (src/worker/orca-context.ts view()) as Orca 1.4.308 makes it: a worktree's project id
  // is the repo's id (a UUID) from workspace.list `projectId`. ?project=1 pretends Orca focuses a workspace
  // of project "Harness project"; ?access=0 plays an Orca that withholds workspace:read (no project, no host).
  const access = params.get('access') !== '0'
  window.__context = {
    project: access && params.get('project') ? { id: 'e3113364-0000-4000-8000-00000000a001', name: 'Harness project' } : null,
    projects: access ? [{ id: 'e3113364-0000-4000-8000-00000000a001', name: 'Harness project' }, { id: 'e3113364-0000-4000-8000-00000000a002', name: 'Other project' }] : [],
    agents: {}, workspace: access, agentStatus: true, host: access ? 'local' : null,
    // Fixture sessions (tools/make-fixture.mjs) Orca has placed in a workspace (names only, as the worker sends).
    workspaces: params.get('workspaces') === '0' ? {} : { 'sess-alpha-0': 'tram-kit', 'sess-alpha-1': 'taskmem' }
  }
  /** Changes the snapshot like a vault edit would: `fn(doc)` mutates it, then the panel hears tram.updated. */
  window.__mutate = async (fn) => {
    const d = await loadDoc()
    fn(d)
    d.generated = new Date(Date.parse(d.generated) + 1000 + Math.random() * 1000).toISOString()
    d.stats = { ...d.stats, nodes: d.nodes.length, edges: d.edges.length }
    emit('tram.updated', status(d))
  }
  /** The worker found (or lost) a vault split: the panel hears tram.status. */
  window.__setSplit = async (next) => {
    split = next ?? null
    emit('tram.status', status(await loadDoc()))
  }
  window.__switches = []
  /** The Vault setting changed outside the panel (Settings → Plugins → TRAM Kit): the buttons must follow. */
  window.__setSource = async (source) => {
    const old = config.source
    config.source = source
    window.__switches.push(`vault switch ${old} -> ${source} (not from the panel)`)
    emit('tram.source', { source })
    emit('tram.status', status(await loadDoc()))
  }
  /** Orca's view changed (project focus or agent status). */  window.__setContext = (patch) => {
    window.__context = { ...window.__context, ...patch }
    emit('tram.context', window.__context)
  }
  window.__motion = params.get('motion') ?? 'auto'
  /** The Motion setting changed (Settings → Plugins → TRAM Kit). */
  window.__setMotion = (mode) => {
    window.__motion = mode
    emit('tram.motion', { motion: mode })
  }
  window.__display = { textSize: params.get('textSize') ?? 'orca', contrast: params.get('contrast') ?? 'off' }
  /** The Text size or High contrast graph setting changed (Settings → Plugins → TRAM Kit). */
  window.__setTextSize = (textSize) => {
    window.__display = { ...window.__display, textSize }
    emit('tram.display', { ...window.__display })
  }
  window.__setContrast = (contrast) => {
    window.__display = { ...window.__display, contrast }
    emit('tram.display', { ...window.__display })
  }
  // Orca's file editor typography (host API 1.6); __setEditorFont(px) plays an editor zoom.
  const typography = () => ({ fontFamily: 'monospace', cssFontFamily: 'monospace', fontSize: window.__editorFont, fontWeight: 'normal', lineHeight: 0, fontLigatures: false, wordWrap: 'off', minimap: false })
  window.__editorFont = Number(params.get('editorFont') ?? 14)
  window.__setEditorFont = (px) => {
    window.__editorFont = px
    emit('orca:editor.typography.changed', typography())
  }
  window.__requests = []
  window.orca = {
    api: { major: 1, minor: 10 },
    locale: 'en',
    host: {
      has: (method) => method === 'editor.readTypography',
      call: async (method) => {
        if (method === 'editor.readTypography') return typography()
        throw Object.assign(new Error(`unknown ${method}`), { code: 'unknown_method' })
      }
    },
    on: (event, fn) => {
      if (!listeners.has(`orca:${event}`)) listeners.set(`orca:${event}`, [])
      listeners.get(`orca:${event}`).push(fn)
      return { dispose() {} }
    },
    plugin: {
      request: async (name, input) => {
        window.__requests.push(name)
        if (messageBytes({ name, input }) > 65536) {  // Orca's panel bridge limit
          throw Object.assign(new Error('Message exceeds the size limit.'), { code: 'too_large' })
        }
        const fn = handlers[name]
        if (!fn) throw Object.assign(new Error(`unknown ${name}`), { code: 'unknown_method' })
        return fn(input ?? {})
      },
      on: (event, fn) => {
        if (!listeners.has(event)) listeners.set(event, [])
        listeners.get(event).push(fn)
        return { dispose() {} }
      }
    },
    storage: {
      get: async (key) => JSON.parse(localStorage.getItem(`tram:${key}`) ?? 'null'),
      // Like Orca's panel bridge: a message over 64 KiB is refused (too_large) and nothing is written.
      set: async (key, value) => {
        if (messageBytes({ key, value }) > 65536) {
          throw Object.assign(new Error('Message exceeds the size limit.'), { code: 'too_large' })
        }
        localStorage.setItem(`tram:${key}`, JSON.stringify(value))
      },
      delete: async (key) => localStorage.removeItem(`tram:${key}`),
      keys: async () => Object.keys(localStorage).filter((k) => k.startsWith('tram:')).map((k) => k.slice(5)),
      onDidChange: () => ({ dispose() {} })
    }
  }
  window.__emit = emit
  window.__harness = true
})()
