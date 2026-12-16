// Smooth changes between two snapshots: nodes and edges that appear fade in, ones that go fade
// out, and agents that attach to another task glide to it. One requestAnimationFrame loop drives
// all of it and calls `draw()` each frame; `fade(key)` is what the style functions read.

const FADE_MS = 650
const MOVE_MS = 900
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2)

export class Motion {
  constructor(draw, reducedMotion) {
    this.draw = draw
    this.reduced = reducedMotion
    this.fades = new Map()
    this.moves = new Map()
    this.frame = 0
    this.onDone = []
  }

  /** 0 = invisible, 1 = fully drawn. */
  fade(key) {
    const f = this.fades.get(key)
    if (!f) return 1
    const t = Math.min(1, (performance.now() - f.start) / FADE_MS)
    const v = ease(t)
    return f.to === 1 ? v : 1 - v
  }

  /** `keys` fade in (`to` 1) or out (`to` 0); `then` runs when they are done. */
  fadeKeys(keys, to, then) {
    if (this.reduced || !keys.length) {
      then?.()
      return
    }
    const start = performance.now()
    for (const key of keys) this.fades.set(key, { start, to })
    if (then) this.onDone.push({ at: start + FADE_MS, run: then })
    this.kick()
  }

  /** Moves node `key` from `from` to `to` ([x, y]) in `graph`. */
  move(graph, key, from, to) {
    if (this.reduced) {
      graph.mergeNodeAttributes(key, { x: to[0], y: to[1] })
      return
    }
    this.moves.set(key, { graph, from, to, start: performance.now() })
    this.kick()
  }

  busy() {
    return this.frame !== 0
  }

  kick() {
    if (!this.frame) this.frame = requestAnimationFrame(() => this.tick())
  }

  tick() {
    const now = performance.now()
    for (const [key, m] of this.moves) {
      const t = Math.min(1, (now - m.start) / MOVE_MS)
      const e = ease(t)
      if (m.graph.hasNode(key)) m.graph.mergeNodeAttributes(key, { x: m.from[0] + (m.to[0] - m.from[0]) * e, y: m.from[1] + (m.to[1] - m.from[1]) * e })
      if (t >= 1) this.moves.delete(key)
    }
    for (const [key, f] of this.fades) if (now - f.start >= FADE_MS && f.to === 1) this.fades.delete(key)
    const due = this.onDone.filter((d) => d.at <= now)
    this.onDone = this.onDone.filter((d) => d.at > now)
    for (const d of due) d.run()
    this.draw()
    const fading = [...this.fades.values()].some((f) => now - f.start < FADE_MS)
    this.frame = this.moves.size || fading || this.onDone.length ? requestAnimationFrame(() => this.tick()) : 0
  }

  clear() {
    if (this.frame) cancelAnimationFrame(this.frame)
    this.frame = 0
    this.fades.clear()
    this.moves.clear()
    this.onDone = []
  }
}
