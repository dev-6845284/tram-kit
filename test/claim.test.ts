// The task claim line (claim-model.js, tram.graph/1.3): holder, last activity, lease end, reservation.
import { assert, test } from 'orca/testing'
// @ts-expect-error plain JS module without type declarations
import { ago, claimInfo, clock } from '../panel/tram/claim-model.js'

const NOW = new Date('2026-12-13T10:00:00Z')
const at = (min: number) => new Date(NOW.getTime() + min * 60000).toISOString()
const task = (fields: Record<string, unknown>) => ({ key: 'pm:t1', kind: 'task', title: 'X', ...fields })

test('ago: minutes, hours, days; bad input is null', () => {
  assert.equal(ago(at(-0.2), NOW), 'just now')
  assert.equal(ago(at(-3), NOW), '3 min ago')
  assert.equal(ago(at(-180), NOW), '3 h ago')
  assert.equal(ago(at(-3 * 1440), NOW), '3 d ago')
  assert.equal(ago(undefined, NOW), null)
  assert.equal(ago('soon', NOW), null)
})

test('clock: local HH:MM today, with the date on another day', () => {
  assert.match(clock(at(42), NOW), /^\d{2}:\d{2}$/)
  assert.match(clock(at(3 * 1440), NOW), /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/)
})

test('a held task: holder, others, activity and lease end', () => {
  const info = claimInfo(task({ holder: 'sub-claude-x', holders: ['ses-a', 'sub-claude-x'], holder_active: at(-3), lease_until: at(42) }), NOW)
  assert.equal(info.state, 'held')
  assert.equal(info.tag, 'held')
  assert.match(info.text, /^held by sub-claude-x \+1 · active 3 min ago · lease ends \d{2}:\d{2}$/)
})

test('an expired lease reads as ended; a missing lease or activity is left out', () => {
  const info = claimInfo(task({ holder: 'ses-a', lease_until: at(-5) }), NOW)
  assert.equal(info.state, 'expired')
  assert.equal(info.tag, 'lease ended')
  assert.match(info.text, /^held by ses-a · lease ended \d{2}:\d{2}$/)
  assert.equal(claimInfo(task({ holder: 'ses-a' }), NOW).text, 'held by ses-a')
})

test('a reservation shows until it expires; nothing for free tasks or other kinds', () => {
  assert.equal(claimInfo(task({ reserved_until: at(8) }), NOW).state, 'reserved')
  assert.equal(claimInfo(task({ reserved_until: at(-1) }), NOW), null)
  assert.equal(claimInfo(task({}), NOW), null)
  assert.equal(claimInfo({ key: 's', kind: 'session', holder: 'x' }, NOW), null)
})
