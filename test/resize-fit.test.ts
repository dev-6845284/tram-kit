// The graph fits again at once when the stage changes size (resize-fit.js): the first size fits
// without waiting, a stream of sizes fits once more after it pauses, a single size only once.
import { assert, test } from 'orca/testing'
// @ts-expect-error plain JS module without type declarations
import { RESIZE_SETTLE_MS, resizeFitter } from '../panel/tram/resize-fit.js'

/** A fake clock and timers: `advance(ms)` runs the timers that come due. */
function fakeTime() {
  let now = 1000
  let next = 1
  const due = new Map<number, { at: number; fn: () => void }>()
  return {
    clock: () => now,
    timers: {
      set: (fn: () => void, ms: number) => { due.set(next, { at: now + ms, fn }); return next++ },
      clear: (id: number) => { due.delete(id) },
    },
    advance(ms: number) {
      now += ms
      for (const [id, t] of [...due].sort((a, b) => a[1].at - b[1].at)) if (t.at <= now) { due.delete(id); t.fn() }
    },
  }
}

function setup() {
  const time = fakeTime()
  const calls: string[] = []
  const onResize = resizeFitter(() => calls.push('now'), () => calls.push('later'), time)
  return { time, calls, onResize }
}

test('a single size change fits at once, and only once', () => {
  const { time, calls, onResize } = setup()
  onResize()
  assert.deepEqual(calls, ['now'])
  time.advance(RESIZE_SETTLE_MS * 3)
  assert.deepEqual(calls, ['now'])
})

test('a stream of sizes fits at once, then once more when it pauses', () => {
  const { time, calls, onResize } = setup()
  onResize()
  for (let i = 0; i < 10; i++) { time.advance(16); onResize() }
  assert.deepEqual(calls, ['now'])
  time.advance(RESIZE_SETTLE_MS - 1)
  assert.deepEqual(calls, ['now'])
  time.advance(2)
  assert.deepEqual(calls, ['now', 'later'])
})

test('a size change after a pause fits at once again', () => {
  const { time, calls, onResize } = setup()
  onResize()
  time.advance(RESIZE_SETTLE_MS + 50)
  onResize()
  assert.deepEqual(calls, ['now', 'now'])
})
