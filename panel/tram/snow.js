// Snowfall over the graph: a theme mark (marks.snow) the person switches on in the theme drawer.
// Off by default, and never with reduced motion. Its own 2D canvas over sigma's, at most FPS frames
// a second, and nothing runs while it is off or the stage has no size.
const FPS = 20
const PER_10K_PX = 1.2

export class Snow {
  constructor(container, reducedMotion) {
    this.container = container
    this.reducedMotion = reducedMotion
    this.look = null
    this.flakes = []
    this.timer = null
    this.canvas = null
  }

  /** `look`: { color, density } to start, null to stop. */
  set(look) {
    this.look = this.reducedMotion ? null : look
    if (!this.look) return this.stop()
    if (!this.canvas) {
      this.canvas = document.createElement('canvas')
      this.canvas.className = 'snow'
      Object.assign(this.canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: '1' })
      this.container.appendChild(this.canvas)
    }
    if (!this.timer) this.tick()
  }

  stop() {
    clearTimeout(this.timer)
    this.timer = null
    this.canvas?.remove()
    this.canvas = null
    this.flakes = []
  }

  tick() {
    this.timer = setTimeout(() => this.tick(), 1000 / FPS)
    const { width, height } = this.container.getBoundingClientRect()
    if (width < 2 || height < 2) return
    const dpr = window.devicePixelRatio || 1
    const w = Math.round(width * dpr)
    const h = Math.round(height * dpr)
    if (this.canvas.width !== w || this.canvas.height !== h) Object.assign(this.canvas, { width: w, height: h })
    const want = Math.round((width * height) / 10_000 * PER_10K_PX * this.look.density)
    while (this.flakes.length < want) this.flakes.push(flake(width, height * Math.random()))
    this.flakes.length = Math.min(this.flakes.length, want)
    const ctx = this.canvas.getContext('2d')
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, height)
    ctx.fillStyle = this.look.color
    for (const f of this.flakes) {
      f.y += f.speed
      f.x += Math.sin((f.y + f.phase) / 30) * 0.3
      if (f.y > height + 4) Object.assign(f, flake(width, -4))
      ctx.globalAlpha = f.alpha
      ctx.beginPath()
      ctx.arc(f.x, f.y, f.r, 0, 2 * Math.PI)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }
}

function flake(width, y) {
  return { x: Math.random() * width, y, r: 0.8 + Math.random() * 1.6, speed: 0.3 + Math.random() * 0.7, phase: Math.random() * 200, alpha: 0.35 + Math.random() * 0.45 }
}
