async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const T = window.__tram
  // Recording-only overlays: a pointer and a caption pill (not part of the panel).
  let cur = document.getElementById('demo-cursor')
  if (!cur) {
    cur = document.createElement('div'); cur.id = 'demo-cursor'
    cur.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24"><path d="M4 2 L4 19 L8.5 15 L11.5 22 L14.5 20.8 L11.6 14 L17.5 14 Z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>'
    Object.assign(cur.style, { position: 'fixed', left: '700px', top: '300px', zIndex: 99999, pointerEvents: 'none', transition: 'left 600ms ease-in-out, top 600ms ease-in-out', filter: 'drop-shadow(0 1px 2px rgba(0,0,0,.5))' })
    document.body.appendChild(cur)
    const cap = document.createElement('div'); cap.id = 'demo-cap'
    Object.assign(cap.style, { position: 'fixed', right: '14px', bottom: '34px', zIndex: 99998, pointerEvents: 'none', padding: '6px 12px', borderRadius: '14px', font: '600 13px system-ui, sans-serif', background: 'rgba(76,141,255,.92)', color: '#fff', opacity: 0, transition: 'opacity 250ms' })
    document.body.appendChild(cap)
  }
  const cap = document.getElementById('demo-cap')
  const say = (t) => { cap.textContent = t; cap.style.opacity = t ? 1 : 0 }
  const move = async (x, y, ms = 650) => { cur.style.transition = `left ${ms}ms ease-in-out, top ${ms}ms ease-in-out`; cur.style.left = `${x}px`; cur.style.top = `${y}px`; await sleep(ms + 80) }
  const pulseCursor = async () => { cur.style.transform = 'scale(.85)'; await sleep(120); cur.style.transform = '' }
  const nodeXY = (key) => { const s = T.view.sigma; const a = s.getNodeDisplayData(key); const p = s.framedGraphToViewport({ x: a.x, y: a.y }); const r = s.getContainer().getBoundingClientRect(); return [r.left + p.x, r.top + p.y] }
  const keyOf = (title) => T.state.nodes.find((n) => n.title.startsWith(title)).key

  await sleep(600)
  say('Agents working now pulse')
  window.__setContext({ agents: { 'sess-alpha-0': 'working', 'sess-alpha-1': 'working' } })
  await sleep(2200)

  say('Live: an agent moves on, a new task appears')
  await window.__mutate((d) => {
    const a11y = d.nodes.find((n) => n.title.startsWith('A11Y PASS'))
    a11y.state = 'in-progress'
    const ses = d.nodes.find((n) => n.session_id === 'sess-alpha-0' && n.kind === 'session')
    ses.tree_parent = a11y.key
    const e = d.edges.find((x) => x.source === ses.key && x.type === 'task'); e.target = a11y.key
    const wave = d.nodes.find((n) => n.title === 'W02 Offline mode')
    d.nodes.push({ key: 'pm:taskalpha-new-demo', kind: 'task', state: 'todo', realm: 'alpha', role: 'branch', title: 'OFFLINE BANNER - show when data is stale', order: 9, path: 'Projects/Project alpha/W02/_tasks/task-new.md', tree_parent: wave.key, depth: wave.depth + 1, created: '2026-12-11', updated: '2026-12-11', archived: false, size: 'S' })
    d.edges.push({ source: 'pm:taskalpha-new-demo', target: wave.key, type: 'projectId', tree: true })
  })
  await sleep(3200)

  say('Click a node to read its note')
  const target = keyOf('claude session 0'); const [x, y] = nodeXY(target)
  await move(x - 4, y - 2, 800)
  await pulseCursor()
  T.view.sigma.emit('clickNode', { node: target, event: { x, y, original: new MouseEvent('click') }, preventSigmaDefault() {} })
  await sleep(2800)

  say('Search with /')
  const box = document.getElementById('search'); const br = box.getBoundingClientRect()
  await move(br.left + 60, br.top + br.height / 2)
  await pulseCursor(); box.focus()
  for (const ch of 'banner') { box.value += ch; box.dispatchEvent(new Event('input', { bubbles: true })); await sleep(170) }
  await sleep(900)
  box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  await sleep(2600)

  say('Esc clears, f fits the graph')
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  await sleep(500)
  const fb = document.getElementById('fit-btn').getBoundingClientRect()
  await move(fb.left + fb.width / 2, fb.top + fb.height / 2)
  await pulseCursor(); document.getElementById('fit-btn').click()
  await sleep(1200)
  await move(700, 300, 700)
  await sleep(800)
  say('')
  await sleep(400)
  return 'done'
}
