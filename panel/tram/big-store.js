// Storage values bigger than one panel message. Orca's panel bridge refuses a message over 64 KiB
// (`too_large`) before it reaches storage, so `storage.set` of a large value fails and nothing is
// written. The tree selection with its saved sets (each a full copy of the unticked keys) passes
// that on a vault of a few hundred notes: the sets lived only in the open panel and were gone after
// a reload (SAVED SETS). A value that fits stays a plain value under its key (the old format, so
// older and newer versions read each other); a bigger one is split into parts under
// `<key>.part.<gen>.<i>`, written first, then a small header under `<key>` names them, so a
// failed write leaves the previous value whole. Pure apart from the storage it is given.

export const PARTS_FORMAT = 'tram.parts/1'
/** Text per part, in UTF-8 bytes: half the bridge limit leaves room for the message around it. */
export const PART_BYTES = 32 * 1024

const encoder = new TextEncoder()
const bytes = (text) => encoder.encode(text).length

/** Splits `text` into pieces of at most `max` UTF-8 bytes, never inside a character. */
export function splitText(text, max = PART_BYTES) {
  const parts = []
  let start = 0
  while (start < text.length) {
    let end = Math.min(text.length, start + max)  // a char is at least one byte
    while (end > start + 1 && bytes(text.slice(start, end)) > max) end = start + Math.floor((end - start) * 0.9)
    if (end < text.length && end - 1 > start && /[\uD800-\uDBFF]/.test(text[end - 1])) end--  // keep a surrogate pair together
    parts.push(text.slice(start, end))
    start = end
  }
  return parts
}

const isHeader = (value) => Boolean(value) && typeof value === 'object' && value.format === PARTS_FORMAT
const partKey = (key, gen, i) => `${key}.part.${gen}.${i}`

/**
 * Reads `key`: the plain value, or the parts a header names joined again. Rejects when storage
 * does or a part is missing, so the caller can tell "nothing saved" (null) from "could not read".
 */
export async function readBig(storage, key) {
  const value = await storage.get(key)
  if (!isHeader(value)) return value ?? null
  const texts = []
  for (let i = 0; i < value.parts; i++) {
    const text = await storage.get(partKey(key, value.gen, i))
    if (typeof text !== 'string') throw new Error(`${key}: part ${i + 1} of ${value.parts} is missing`)
    texts.push(text)
  }
  return JSON.parse(texts.join(''))
}

/** Writes `value` under `key` (split when big), then drops parts no header names any more. */
export async function writeBig(storage, key, value, max = PART_BYTES) {
  const text = JSON.stringify(value)
  if (bytes(text) <= max) {
    await storage.set(key, value)
  } else {
    const gen = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
    const parts = splitText(text, max)
    for (const [i, part] of parts.entries()) await storage.set(partKey(key, gen, i), part)
    await storage.set(key, { format: PARTS_FORMAT, gen, parts: parts.length })
  }
  await dropStale(storage, key)
}

/** Removes `<key>.part.*` entries the current header does not name (older generations, failed writes). */
async function dropStale(storage, key) {
  if (!storage.keys || !storage.delete) return
  const header = await storage.get(key)
  const keep = isHeader(header) ? `${key}.part.${header.gen}.` : null
  for (const k of await storage.keys()) {
    if (k.startsWith(`${key}.part.`) && (!keep || !k.startsWith(keep))) await storage.delete(k)
  }
}
