// When the stage changes size the graph fits again at once, on the first frame drawn at the new
// size: a shot taken at a forced width, or the first frames after a panel resize, showed the graph
// fitted for the old size while a debounced fit waited. Only a stream of resizes (a drag) waits:
// the first size fits at once, the rest once the stream has paused. Pure: timers are passed in.

/** A resize this soon after the previous one is part of a stream, in ms; the stream's last size fits after it. */
export const RESIZE_SETTLE_MS = 120

/**
 * Returns `onResize()`: call it after each stage size change that should fit. `fitNow()` fits at once
 * without animation (the first size of a stream); `fitLater()` fits once a stream has paused, and
 * only when sizes came after the one fitted at once. `clock` and `timers` default to the browser's.
 */
export function resizeFitter(fitNow, fitLater, {
  clock = () => performance.now(),
  timers = { set: (fn, ms) => setTimeout(fn, ms), clear: (id) => clearTimeout(id) },
  settle = RESIZE_SETTLE_MS,
} = {}) {
  let last = -Infinity
  let timer = null
  let stale = false
  return function onResize() {
    const now = clock()
    const streaming = now - last < settle
    last = now
    if (timer !== null) timers.clear(timer)
    if (streaming) stale = true
    else {
      stale = false
      fitNow()
    }
    timer = timers.set(() => {
      timer = null
      if (stale) fitLater()
      stale = false
    }, settle)
  }
}
