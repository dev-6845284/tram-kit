// The setup form (panel/tram/setup-fields.js, ui.js setupForm) saves only what the person changed.
// Regression: with the header's SSH button on and no SSH host, the form showed only the SSH side,
// left "This computer" blank, and Save wrote tmPath = '' over the saved local setting. Synthetic paths only.
import { assert, test } from 'orca/testing'
// @ts-expect-error plain JS module without type declarations
import { changedSettings, setupPrefill } from '../panel/tram/setup-fields.js'

const SAVED = { source: 'remote', tmPath: '/home/user/.local/bin/tm', vault: '/home/user/vault', sshHost: '', remoteTmPath: '', remoteVault: '' }
const UNSET_SSH = { phase: 'unconfigured', mode: 'remote', side: 'remote', source: '', tmPath: '', vault: '', sshHost: '' }

/** What the worker's tram.config handler does: writes each string field it was sent. */
function saveInto(settings: Record<string, string>, input: Record<string, string>) {
  const next = { ...settings }
  for (const key of Object.keys(next)) if (typeof input[key] === 'string') next[key] = input[key]
  return next
}

/** The form as shown, then Save with `typed` changes. */
function submit(status: Record<string, unknown>, typed: Record<string, string> = {}) {
  const prefill = setupPrefill(status)
  return changedSettings(prefill, { ...prefill, ...typed })
}

test('Save on the SSH-side form does not wipe the saved local tm and vault', () => {
  assert.deepEqual(submit(UNSET_SSH), {})
  assert.deepEqual(saveInto(SAVED, submit(UNSET_SSH)), SAVED)
  const after = saveInto(SAVED, submit(UNSET_SSH, { sshHost: ' user@vault-host.example ' }))
  assert.equal(after.sshHost, 'user@vault-host.example')
  assert.equal(after.tmPath, SAVED.tmPath)
  assert.equal(after.vault, SAVED.vault)
})

test('prefill fills the side the worker resolved; status.side wins over the mode', () => {
  const remote = setupPrefill({ ...UNSET_SSH, side: 'remote', tmPath: '/opt/tm', vault: '/srv/vault', sshHost: 'h' })
  assert.deepEqual(remote, { tmPath: '', vault: '', sshHost: 'h', remoteTmPath: '/opt/tm', remoteVault: '/srv/vault' })
  const local = setupPrefill({ mode: 'remote', side: 'local', tmPath: '/x/tm', vault: '/x/v', sshHost: '' })
  assert.equal(local.tmPath, '/x/tm')
  assert.equal(local.remoteTmPath, '')
  assert.equal(setupPrefill({ mode: 'auto', tmPath: '/x/tm', vault: '', sshHost: '' }).tmPath, '/x/tm')
})

test('values filled from tm-route are not saved unless edited; a cleared field is saved as empty', () => {
  const routed = { phase: 'unconfigured', mode: 'remote', side: 'remote', tmPath: '', vault: '/srv/vault', sshHost: 'vault-host.example' }
  assert.deepEqual(submit(routed, { remoteTmPath: '/opt/tm' }), { remoteTmPath: '/opt/tm' })
  assert.deepEqual(submit(routed, { remoteVault: '' }), { remoteVault: '' })
  assert.deepEqual(submit(routed, { remoteVault: ' /srv/vault ' }), {})
})
