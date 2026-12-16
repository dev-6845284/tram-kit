// Writes storage values that can grow (the graph layout, the tree's folding, filter sets, custom
// themes) through big-store.js, one write at a time. Orca's panel bridge refuses a message over
// 64 KiB, so a big value goes in parts (SAVED SETS v2); two writeBig calls on one key must not run
// at once (one could drop the other's parts), so saves are queued and only the latest value per
// key is written. Failures go to `onError` instead of being swallowed. Pure apart from storage.
import { readBig, writeBig } from './big-store.js'

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export class BigSaver {
  /**
   * `onError(error, key)`: a read or write failed; `delay` (ms): wait before writing, so a burst
   * of saves (layout ticks, folding several rows) becomes one write and never blocks the UI.
   */
  constructor(storage, { onError = (e, key) => console.error(`${key}: ${e?.message ?? e}`), delay = 0 } = {}) {
    Object.assign(this, { storage, onError, delay })
    this.pending = new Map()
    this.idle = null
  }

  /** The stored value (plain or in parts), or null when nothing is saved or it cannot be read (reported). */
  async read(key) {
    try {
      return await readBig(this.storage, key).catch(() => readBig(this.storage, key))
    } catch (error) {
      this.onError(error, key)
      return null
    }
  }

  /**
   * Queues `value` under `key`; a function is called when the write starts, so the newest value
   * goes out. Resolves once the queue is written (failures reported, never rejected).
   */
  save(key, value) {
    this.pending.set(key, value)
    return (this.idle ??= this.run())
  }

  /** Resolves when nothing is waiting to be written. */
  flush() {
    return this.idle ?? Promise.resolve()
  }

  async run() {
    if (this.delay) await pause(this.delay)
    while (this.pending.size) {
      const [key, value] = this.pending.entries().next().value
      this.pending.delete(key)
      try {
        await writeBig(this.storage, key, typeof value === 'function' ? value() : value)
      } catch (error) {
        this.onError(error, key)
      }
    }
    this.idle = null  // no await since the loop's last check: a save made now starts a new run
  }
}
