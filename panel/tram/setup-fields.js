// The setup form's data (ui.js setupForm), free of DOM so tests run it in Node. The form shows the
// settings of the side the worker resolved (status.side), so a Save sends only the fields the
// person changed: a field the form left blank, or filled from tm-route's route.json, is never
// written back over a saved setting.

export const SETUP_KEYS = ['tmPath', 'vault', 'sshHost', 'remoteTmPath', 'remoteVault']

/** The form's starting values: status.tmPath and status.vault belong to `status.side` (the mode when absent). */
export function setupPrefill(status) {
  const side = status.side ?? (status.mode === 'remote' ? 'remote' : 'local')
  const [tmKey, vaultKey] = side === 'remote' ? ['remoteTmPath', 'remoteVault'] : ['tmPath', 'vault']
  const values = Object.fromEntries(SETUP_KEYS.map((key) => [key, '']))
  values[tmKey] = status.tmPath || ''
  values[vaultKey] = status.vault || ''
  values.sshHost = status.sshHost || ''
  return values
}

/** The settings to save: only fields whose trimmed text differs from what the form started with. */
export function changedSettings(prefill, values) {
  const out = {}
  for (const key of SETUP_KEYS) {
    const value = String(values[key] ?? '').trim()
    if (value !== (prefill[key] ?? '').trim()) out[key] = value
  }
  return out
}
