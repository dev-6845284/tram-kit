// Vault switches: the worker's log line (src/worker/vault-switch.ts) and the panel notice's pure
// parts (panel/tram/vault-notice.js). The notice's DOM is checked in the browser harness.
import { assert, test } from 'orca/testing'
import { modeName, readTrigger, TRIGGER_WAIT_MS, VaultSwitchLog } from '../src/worker/vault-switch'

test('vault switch log: old -> new with the panel trigger; nothing for the same value', () => {
  const lines: string[] = []
  let now = 1_000
  const log = new VaultSwitchLog((m) => lines.push(m), () => now)
  log.prime('auto')
  log.expect('remote', { kind: 'pointer', trusted: true })
  log.changed('remote')
  log.changed('remote')  // the panel's own write and Orca's echo of it
  log.expect('auto', { kind: 'undo', trusted: true })
  log.changed('auto')
  log.expect('local', { kind: 'keyboard', trusted: false })
  log.changed('local')
  assert.deepEqual(lines, [
    'vault switch auto -> remote (panel pointer, trusted)',
    'vault switch remote -> auto (panel undo, trusted)',
    'vault switch auto -> local (panel keyboard, untrusted)'
  ])
})

test('vault switch log: a change the panel did not announce, or announced long ago, is not from the panel', () => {
  const lines: string[] = []
  let now = 1_000
  const log = new VaultSwitchLog((m) => lines.push(m), () => now)
  log.prime('local')
  log.changed('remote')  // Settings, or another window
  log.expect('auto', { kind: 'pointer', trusted: true })
  now += TRIGGER_WAIT_MS + 1
  log.changed('auto')
  log.expect('remote', { kind: 'pointer', trusted: true })
  log.changed('local')  // not the value announced
  assert.deepEqual(lines, [
    'vault switch local -> remote (not from the panel)',
    'vault switch remote -> auto (not from the panel)',
    'vault switch auto -> local (not from the panel)'
  ])
})

test('vault switch log: only known values and trigger kinds reach the log', () => {
  assert.equal(modeName('C:/somewhere'), 'unknown')
  assert.equal(modeName('remote'), 'remote')
  assert.deepEqual(readTrigger({ kind: 'pointer', trusted: true, extra: 'x' }), { kind: 'pointer', trusted: true })
  assert.equal(readTrigger({ kind: 'script', trusted: true }), null)
  assert.equal(readTrigger({ kind: 'pointer', trusted: 'yes' }), null)
  assert.equal(readTrigger(undefined), null)
})

test('panel notice: names the vault it switched to; keyboard and pointer clicks tell apart', async () => {
  // @ts-expect-error plain JS module without type declarations
  const { NOTICE_MS, switchText, switchTrigger } = await import('../panel/tram/vault-notice.js')
  assert.equal(switchText('remote'), 'Switched to SSH host')
  assert.equal(switchText('local'), 'Switched to this computer')
  assert.equal(switchText('auto'), 'Switched to follow workspace')
  assert.deepEqual(switchTrigger({ detail: 0, isTrusted: true }), { kind: 'keyboard', trusted: true })
  assert.deepEqual(switchTrigger({ detail: 1, isTrusted: true }), { kind: 'pointer', trusted: true })
  assert.deepEqual(switchTrigger({ detail: 1, isTrusted: false }, 'undo'), { kind: 'undo', trusted: false })
  assert.equal(NOTICE_MS, 5 * 60 * 1000)
})
