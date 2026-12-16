// A soft ring that grows and fades around each agent working right now (stages.js workingAgents),
// in the node's colour, every PERIOD_MS. Drawn on its own 2D canvas over sigma's, so sigma does not
// redraw for it: at most FPS frames a second, and only while such a node is on the stage. Nothing
// runs when no agent works. Reduced motion: a still ring. A theme may ask for `sparkle` instead:
// small four-point stars circling the node and twinkling (still stars under reduced motion).
import { colorKey } from './style.js'

const PERIOD_MS = 1500
const FPS = 20
/** The ring grows from the node's edge to this many radii beyond it... */
const GROW = 0.9
/** ...fading from this opacity. */
const ALPHA = 0.55
/** Working is checked again this often, so an agent that stops heartbeating stops pulsing (ms). */
const RECHECK_MS = 60 * 1000

export class Pulse {
  /** `working()`: the keys to pulse now; asked on set() and every RECHECK_MS while any pulse. */
  constructor(view, container, working) {
    this.view = view
    this.working = working
    this.keys = new Set()
    this.timer = null
    this.recheck = null
    this.canvas = document.createElement('canvas')
    // A canvas is a replaced element: inset alone does not size it, so without width/height it shows
    // at its bitmap size (CSS size x devicePixelRatio) and the rings drift off their nodes when dpr != 1.
    Object.assign(this.canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: '1' })
    container.appendChild(this.canvas)
  }

  /** Reads the working agents again and starts or stops the pulse. */
  update() {
    this.keys = this.working()
    clearInterval(this.recheck)
    this.recheck = this.keys.size ? setInterval(() => this.update(), RECHECK_MS) : null
    this.wake()
  }

  /** Something moved (camera, layout, filter): draw now, and keep going while a ring is on the stage. */
  wake() {
    if (this.timer) return
    const shown = this.draw(performance.now())
    if (shown && !this.view.reducedMotion) this.timer = setTimeout(() => { this.timer = null; this.wake() }, 1000 / FPS)
  }

  /** Draws the rings at time `now`; whether any was on the stage. */
  draw(now) {
    const { canvas, view } = this
    const s = view.sigma
    const { width, height } = s.getDimensions()
    const dpr = window.devicePixelRatio || 1
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      Object.assign(canvas, { width: Math.round(width * dpr), height: Math.round(height * dpr) })
    }
    const ctx = canvas.getContext('2d')
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, height)
    const phase = view.reducedMotion ? 0.35 : (now % PERIOD_MS) / PERIOD_MS
    const sparkle = view.theme?.working?.style === 'sparkle'
    let shown = false
    for (const key of this.keys) {
      const ring = this.ring(key, width, height)
      if (!ring) continue
      shown = true
      if (sparkle) drawSparkles(ctx, ring, phase)
      else drawRing(ctx, ring, phase)
    }
    ctx.globalAlpha = 1
    return shown
  }

  /** Where the ring of `key` goes on screen, or null when it is hidden, dimmed (focus or legend) or off the stage. */
  ring(key, width, height) {
    const { view } = this
    if (!view.graph.hasNode(key) || view.hidden.has(key)) return null
    const node = view.graph.getNodeAttribute(key, 'node')
    const d = view.sigma.getNodeDisplayData(key)
    if (!d || view.dimNode({ node })) return null
    const p = view.sigma.framedGraphToViewport(d)
    const r = view.sigma.scaleSize(d.size)
    if (p.x + 3 * r < 0 || p.x - 3 * r > width || p.y + 3 * r < 0 || p.y - 3 * r > height) return null
    return { x: p.x, y: p.y, r, color: view.theme?.working?.color ?? view.theme?.[colorKey(node)] ?? view.theme?.text ?? '#888' }
  }

  kill() {
    clearTimeout(this.timer)
    clearInterval(this.recheck)
    this.canvas.remove()
  }
}

function drawRing(ctx, ring, phase) {
  ctx.beginPath()
  ctx.arc(ring.x, ring.y, ring.r * (1 + GROW * phase) + 2, 0, 2 * Math.PI)
  ctx.strokeStyle = ring.color
  ctx.globalAlpha = ALPHA * (1 - phase)
  ctx.lineWidth = 2
  ctx.stroke()
}

const SPARKS = 5

/** Five small stars on a circle just outside the node, turning slowly, each twinkling in turn. */
function drawSparkles(ctx, ring, phase) {
  ctx.fillStyle = ring.color
  const orbit = ring.r + 5
  for (let i = 0; i < SPARKS; i++) {
    const angle = (i / SPARKS + phase / SPARKS) * 2 * Math.PI
    const twinkle = 0.5 + 0.5 * Math.sin((phase + i / SPARKS) * 2 * Math.PI)
    const size = 2 + 2.5 * twinkle
    ctx.globalAlpha = 0.45 + 0.5 * twinkle
    star(ctx, ring.x + Math.cos(angle) * orbit, ring.y + Math.sin(angle) * orbit, size)
  }
}

function star(ctx, x, y, r) {
  ctx.beginPath()
  for (let k = 0; k < 8; k++) {
    const d = k % 2 ? r * 0.28 : r
    const a = (k / 8) * 2 * Math.PI
    ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d)
  }
  ctx.closePath()
  ctx.fill()
}
