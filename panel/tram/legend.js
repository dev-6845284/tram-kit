// The graph's legend: a small overlay in the stage's corner that says what the node shapes and
// icons, the colours, the lines and the working pulse mean. It lists only what the graph shows now
// (style.js legendModel) and draws every swatch from style.js and the active theme, the same
// source the renderer uses. Hovering an entry lights its nodes or lines (view.spotlight).
import { colorKey, edgeKind, edgeLook, legendModel, lookOf } from './style.js'
import { artImage, el, icon, iconButton, swatch } from './ui.js'

const OPEN_KEY = 'graph.legend.open'

export class GraphLegend {
  /** `root`: the overlay; `button`: its toggle in the graph bar; `storage`: the panel's storage. */
  constructor(root, button, view, storage) {
    Object.assign(this, { root, button, view, storage, theme: null, art: null })
    button.addEventListener('click', () => this.setOpen(root.hidden))
  }

  /** Opens the legend again if it was open when the panel closed. */
  async load() {
    this.setOpen((await this.storage.get(OPEN_KEY).catch(() => null)) === true, false)
  }

  setOpen(open, save = true) {
    this.root.hidden = !open
    this.button.setAttribute('aria-expanded', String(open))
    if (save) void this.storage.set(OPEN_KEY, open).catch(() => {})
    if (open) this.render()
    else this.view.spotlight(null)
  }

  /** Closes it (Escape); false when it was not open. */
  close() {
    if (this.root.hidden) return false
    this.setOpen(false)
    this.button.focus()
    return true
  }

  /** The theme (and its art, or null) or what the graph shows changed. */
  update(theme, art = null) {
    this.theme = theme
    this.art = art
    if (!this.root.hidden) this.render()
  }

  /** The nodes and edges on the stage now (not hidden by the filter or the ticks, nor folded away). */
  shown() {
    const { graph, hidden } = this.view
    const nodes = []
    graph.forEachNode((key, a) => { if (!hidden.has(key)) nodes.push(a.node) })
    const edges = []
    graph.forEachEdge((key, a) => { if (this.view.edgeShown(a.edge)) edges.push(a.edge) })
    return { nodes, edges }
  }

  render() {
    if (!this.theme) return
    const { nodes, edges } = this.shown()
    const working = this.view.pulse?.keys ?? new Set()
    const model = legendModel(nodes, edges, working)
    const close = iconButton('x', 'Close the legend (Esc)', () => this.close(), { class: 'icon tiny lg-close' })
    const groups = [
      this.group('Type', model.types.map((t) => this.typeItem(t))),
      this.group('Colour', model.colors.map((c) => this.colorItem(c))),
      this.group('Lines', model.lines.map((l) => this.lineItem(l))),
      model.working ? this.group('Marks', [this.workingItem(nodes, working)]) : null
    ]
    const why = this.view.graph.order ? 'Nothing shown: the filter or the ticks hide every note.' : 'No notes in the graph yet.'
    const empty = nodes.length ? null : el('p', { class: 'meta', text: why })
    this.root.replaceChildren(close, ...groups.filter(Boolean), ...(empty ? [empty] : []))
  }

  group(title, items) {
    if (!items.length) return null
    return el('div', { class: 'lg-items', role: 'group', 'aria-label': title }, [el('span', { class: 'lg-h', text: title }), ...items])
  }

  /** One entry: `mark` then its text; hovering lights what `spot` picks. */
  item(mark, label, note, spot) {
    const text = el('span', { text: label }, [note ? el('span', { class: 'lg-note', text: ` · ${note}` }) : null])
    return el('span', {
      class: 'lg-item',
      onmouseenter: () => this.view.spotlight(spot),
      onmouseleave: () => this.view.spotlight(null)
    }, [mark, text])
  }

  typeItem(look) {
    const { structure, glyph } = this.theme
    const url = look.sample && this.art?.imageUrl(look.sample)
    const mark = url
      ? el('span', { class: `lg-node ${look.shape}`, 'aria-hidden': 'true' }, [artImage(url, this.art.full ? null : { color: structure, shape: look.shape })])
      : el('span', { class: `lg-node ${look.shape}`, 'aria-hidden': 'true' }, [
        el('span', { class: `shape ${look.shape}`, style: `background:${structure}` }),
        el('span', { class: 'lg-glyph', style: `color:${glyph}` }, [icon(look.glyph)])
      ])
    return this.item(mark, look.label, '', { node: (n) => lookOf(n).id === look.id, edge: () => false })
  }

  colorItem(entry) {
    return this.item(swatch(this.theme[entry.id] ?? this.theme.text), entry.label, entry.note,
      { node: (n) => colorKey(n) === entry.id, edge: () => false })
  }

  lineItem(line) {
    const { color, size, dash, gap, gapColor } = edgeLook(line.sample, this.theme)
    const h = Math.max(2, Math.round(size * 1.8))
    const fill = dash ? `repeating-linear-gradient(90deg,${color} 0 ${dash}px,${gapColor ?? 'transparent'} ${dash}px ${dash + (gap || dash)}px)` : color
    const mark = el('span', { class: 'lg-line', style: `background:${fill};height:${h}px` })
    const ends = new Set()
    this.view.graph.forEachEdge((key, a, s, t) => { if (edgeKind(a.edge) === line.id && this.view.edgeShown(a.edge)) ends.add(s).add(t) })
    return this.item(mark, line.label, '', { node: (n) => ends.has(n.key), edge: (e) => edgeKind(e) === line.id })
  }

  /** The pulse ring, in the colour of a working agent (pulse.js draws it in the node's colour). */
  workingItem(nodes, working) {
    const sample = nodes.find((n) => working.has(n.key))
    const color = this.theme.working?.color ?? this.theme[colorKey(sample)] ?? this.theme.text
    const sparkle = this.theme.working?.style === 'sparkle'
    const mark = el('span', { class: `lg-ring${sparkle ? ' sparkle' : ''}`, style: `border-color:${color}` }, [swatch(color)])
    return this.item(mark, 'Agent working now', sparkle ? 'sparkles' : 'pulses', { node: (n) => working.has(n.key), edge: () => false })
  }
}
