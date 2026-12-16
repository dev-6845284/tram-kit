// Sends a theme package the drawer's file picker read to the worker (src/worker/theme-upload.ts):
// base64 parts small enough for one plugin request each. The worker checks the zip itself.

/** Raw bytes per part: 24 KiB is 32 KiB of base64, the worker's PART_CHARS (under the bridge's 64 KiB). */
export const PART_BYTES = 24 * 1024
/** Same as the worker's ZIP_LIMITS.zipBytes: bigger files are refused before sending. */
export const MAX_ZIP_BYTES = 1024 * 1024

export function toBase64(bytes) {
  let text = ''
  for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000))
  return btoa(text)
}

/** A refusal shaped like the worker's ThemeImportResult, for checks made before sending. */
export const refusal = (source, message) => ({ ok: false, at: new Date().toISOString(), source, message, warnings: [] })

/**
 * Uploads `file` (a File from <input type=file>) with `request(name, input)`; resolves to the
 * worker's ThemeImportResult.
 */
export async function uploadTheme(file, request) {
  const name = String(file?.name ?? '')
  if (!/\.zip$/i.test(name)) return refusal(name, 'pick a .zip file (a TRAM theme package)')
  if (file.size > MAX_ZIP_BYTES) return refusal(name, `larger than ${MAX_ZIP_BYTES / 1024} KiB`)
  const bytes = new Uint8Array(await file.arrayBuffer())
  const parts = Math.max(1, Math.ceil(bytes.length / PART_BYTES))
  const upload = `u${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
  let result = null
  for (let part = 0; part < parts; part++) {
    const data = toBase64(bytes.subarray(part * PART_BYTES, (part + 1) * PART_BYTES))
    result = await request('tram.themeAdd', { upload, name, part, parts, data })
  }
  return result && typeof result.ok === 'boolean' ? result : refusal(name, 'the worker did not answer the last part')
}
