// The Motion setting (0.6.4): follow the system's reduced-motion preference, always animate, or never.
import { assert, test } from 'orca/testing'
// @ts-expect-error plain JS module without type declarations
import { motionMode, reduceMotion } from '../panel/tram/motion-pref.js'
import { motionSetting } from '../src/worker/motion'

test('motion: follow system is still only when the system asks for reduced motion', () => {
  assert.equal(reduceMotion('auto', true), true)
  assert.equal(reduceMotion('auto', false), false)
})

test('motion: always animates and never stays still, whatever the system says', () => {
  assert.equal(reduceMotion('always', true), false)
  assert.equal(reduceMotion('always', false), false)
  assert.equal(reduceMotion('never', true), true)
  assert.equal(reduceMotion('never', false), true)
})

test('motion: an unknown or missing mode follows the system', () => {
  assert.equal(motionMode('sometimes'), 'auto')
  assert.equal(motionMode(undefined), 'auto')
  assert.equal(reduceMotion(undefined, true), true)
  assert.equal(reduceMotion('sometimes', false), false)
})

test('motion: the worker reads the setting, a blank or unknown value is auto', () => {
  assert.equal(motionSetting({ motion: 'always' }), 'always')
  assert.equal(motionSetting({ motion: 'never' }), 'never')
  assert.equal(motionSetting({ motion: '' }), 'auto')
  assert.equal(motionSetting({ motion: 'fast' }), 'auto')
  assert.equal(motionSetting({}), 'auto')
  assert.equal(motionSetting(null), 'auto')
})
