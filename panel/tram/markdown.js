// A small, safe Markdown renderer for the note view. Everything is HTML-escaped first; the only
// markup added is our own. Wikilinks become in-panel links (`data-key`), external links stay text.

export function escapeHtml(text) {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
}

/** Inline Markdown on one escaped line. `resolve(target)` gives a node key or null. */
export function inline(text, resolve) {
  let out = escapeHtml(text)
  const codes = []
  out = out.replace(/`([^`]+)`/g, (_, code) => `\u0000${codes.push(code) - 1}\u0000`)
  out = out.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, target, alias) => {
    const key = resolve(target.trim())
    const label = alias ?? target
    return key ? `<a href="#" class="wl" data-key="${escapeHtml(key)}">${label}</a>` : `<span class="wl-missing">${label}</span>`
  })
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, url) => `<span class="ext" title="${url}">${label}</span>`)
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  out = out.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
  return out.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[Number(i)]}</code>`)
}

function flushList(state, html) {
  if (state.list) html.push(`</${state.list}>`)
  state.list = null
}

/** Markdown text to an HTML string. */
export function render(markdown, resolve = () => null) {
  const html = []
  const state = { list: null, fence: null, para: [] }
  const flushPara = () => {
    if (state.para.length) html.push(`<p>${state.para.map((l) => inline(l, resolve)).join(' ')}</p>`)
    state.para = []
  }
  for (const line of markdown.split('\n')) {
    if (state.fence !== null) {
      if (/^```/.test(line)) {
        html.push(`<pre><code>${escapeHtml(state.fence.join('\n'))}</code></pre>`)
        state.fence = null
      } else state.fence.push(line)
      continue
    }
    if (/^```/.test(line)) {
      flushPara()
      flushList(state, html)
      state.fence = []
      continue
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line)
    const bullet = /^\s*[-*+]\s+(.*)$/.exec(line)
    const numbered = /^\s*\d+[.)]\s+(.*)$/.exec(line)
    const quote = /^>\s?(.*)$/.exec(line)
    if (heading || bullet || numbered || quote || !line.trim()) flushPara()
    if (!bullet && !numbered) flushList(state, html)
    if (heading) {
      const level = Math.min(heading[1].length + 2, 6)
      html.push(`<h${level}>${inline(heading[2], resolve)}</h${level}>`)
    } else if (bullet || numbered) {
      const tag = bullet ? 'ul' : 'ol'
      if (state.list !== tag) {
        flushList(state, html)
        html.push(`<${tag}>`)
        state.list = tag
      }
      html.push(`<li>${inline((bullet ?? numbered)[1], resolve)}</li>`)
    } else if (quote) {
      html.push(`<blockquote>${inline(quote[1], resolve)}</blockquote>`)
    } else if (line.trim()) {
      state.para.push(line.trim())
    }
  }
  if (state.fence !== null) html.push(`<pre><code>${escapeHtml(state.fence.join('\n'))}</code></pre>`)
  flushPara()
  flushList(state, html)
  return html.join('\n')
}
