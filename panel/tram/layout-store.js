// The graph layout (node positions) and the tree's folding in plugin storage. Both grow with the
// vault: the layout of ~1000 notes is ~40 KB, near the 64 KiB a panel message may carry, so they
// are written in parts when big (big-store.js), queued and a moment after the last change
// (saver.js), and a failure is reported instead of lost (SAVED SETS v2). Old plain values load.
import { BigSaver } from './saver.js'

// v5 (0.5.7): clusters gather round their cores; v6 (0.6.1): subtasks round their parent task, not
// their wave. Older saved positions are dropped so the layout runs once more.
export const POSITIONS_KEY = 'graph.positions.v6'
export const EXPANDED_KEY = 'tree.expanded'
/** Waits this long after the last save before writing, so layout and folding bursts write once. */
export const SAVE_DELAY = 250

const isMap = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

export class LayoutStore {
  /** `onError(error, what)`: `what` is 'Graph layout' or 'Tree folding'. */
  constructor(storage, { onError = () => {}, delay = SAVE_DELAY } = {}) {
    const what = (key) => (key.startsWith(POSITIONS_KEY) ? 'Graph layout' : 'Tree folding')
    this.saver = new BigSaver(storage, { delay, onError: (error, key) => onError(error, what(key)) })
  }

  /** The demo's layout has its own key, so it never replaces a vault's. */
  positionsKey(demo) {
    return demo ? `${POSITIONS_KEY}.demo` : POSITIONS_KEY
  }

  /** Saved positions ({ key: {x, y} }), {} when there are none or they cannot be read. */
  async positions(demo) {
    const saved = await this.saver.read(this.positionsKey(demo))
    return isMap(saved) ? saved : {}
  }

  savePositions(demo, positions) {
    return this.saver.save(this.positionsKey(demo), positions)
  }

  /** The expanded tree rows' keys, or null when none are saved. */
  async expanded() {
    const saved = await this.saver.read(EXPANDED_KEY)
    return Array.isArray(saved) ? saved : null
  }

  saveExpanded(keys) {
    return this.saver.save(EXPANDED_KEY, keys)
  }

  /** Resolves once every queued save is written. */
  flush() {
    return this.saver.flush()
  }
}
