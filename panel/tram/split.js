// Resizable panes: a gutter between two panes sets the first pane's share (0..1) of the parent,
// by dragging or with the arrow keys. The shares are kept in storage.
import { el } from './ui.js'

const STORE_KEY = 'layout.split'
const MIN = 0.12
const MAX = 0.88

/**
 * Makes `gutter` resize `first` inside `parent` along `axis` ('x' = side by side, 'y' = stacked).
 * `name` is the share's key in storage; `initial` its default.
 */
export function makeSplit({ parent, first, gutter, axis, name, initial, storage, onResize }) {
  let share = initial
  const apply = () => {
    first.style.flexBasis = `${(share * 100).toFixed(2)}%`
    gutter.setAttribute('aria-valuenow', String(Math.round(share * 100)))
    onResize?.()
  }
  const persist = async () => {
    const all = (await storage.get(STORE_KEY).catch(() => null)) ?? {}
    await storage.set(STORE_KEY, { ...all, [name]: share }).catch(() => {})
  }
  gutter.setAttribute('role', 'separator')
  gutter.setAttribute('aria-orientation', axis === 'x' ? 'vertical' : 'horizontal')
  gutter.setAttribute('aria-valuemin', String(MIN * 100))
  gutter.setAttribute('aria-valuemax', String(MAX * 100))
  gutter.tabIndex = 0
  gutter.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    gutter.setPointerCapture(e.pointerId)
    const box = parent.getBoundingClientRect()
    const move = (ev) => {
      const pos = axis === 'x' ? (ev.clientX - box.left) / box.width : (ev.clientY - box.top) / box.height
      share = Math.min(MAX, Math.max(MIN, pos))
      apply()
    }
    const up = () => {
      gutter.removeEventListener('pointermove', move)
      gutter.removeEventListener('pointerup', up)
      void persist()
    }
    gutter.addEventListener('pointermove', move)
    gutter.addEventListener('pointerup', up)
  })
  gutter.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -0.04, ArrowUp: -0.04, ArrowRight: 0.04, ArrowDown: 0.04 }[e.key]
    if (!step) return
    e.preventDefault()
    share = Math.min(MAX, Math.max(MIN, share + step))
    apply()
    void persist()
  })
  void storage.get(STORE_KEY).catch(() => null).then((all) => {
    if (typeof all?.[name] === 'number') share = Math.min(MAX, Math.max(MIN, all[name]))
    apply()
  })
  apply()
  return { set: (v) => { share = v; apply() } }
}

export const gutterEl = (label) => el('div', { class: 'gutter', 'aria-label': label })
