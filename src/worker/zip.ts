// A small, strict reader for theme packages (.zip). Reads the central directory, refuses what a
// theme never needs (encryption, symlinks, nested archives, absolute or `..` paths, ZIP64,
// multi-disk, unknown compression) and inflates only the entries asked for, with size caps
// checked before and after inflating. node:zlib only; no dependency.
import { inflateRawSync } from 'node:zlib'

export const ZIP_LIMITS = {
  /** The .zip file itself. */
  zipBytes: 1024 * 1024,
  /** All entries together, uncompressed (as the archive declares them, and as inflated). */
  totalBytes: 2 * 1024 * 1024,
  entries: 200,
  /** Largest uncompressed / compressed size of one entry (a zip bomb compresses far better). */
  ratio: 100
}

export class ZipError extends Error {}

export type ZipEntry = { name: string; data: Buffer }
type Header = { name: string; method: number; flags: number; crc: number; size: number; packed: number; offset: number; mode: number }

const EOCD = 0x06054b50
const CENTRAL = 0x02014b50
const LOCAL = 0x04034b50
const ARCHIVE = /\.(zip|jar|war|apk|7z|rar|tar|gz|tgz|bz2|xz|zst)$/i

function findEnd(buf: Buffer): number {
  const stop = Math.max(0, buf.length - 22 - 0xffff)
  for (let at = buf.length - 22; at >= stop; at--) if (buf.readUInt32LE(at) === EOCD) return at
  throw new ZipError('not a zip file')
}

/** Whether a stored path is safe to name: relative, no `..`, no drive, no backslashes or NUL. */
export function safeName(name: string): boolean {
  if (!name || name.length > 255 || /[\\\0]/.test(name) || name.startsWith('/') || /^[A-Za-z]:/.test(name)) return false
  return !name.split('/').some((part) => part === '..' || part === '.')
}

function readHeader(buf: Buffer, at: number): { header: Header; next: number } {
  if (at + 46 > buf.length || buf.readUInt32LE(at) !== CENTRAL) throw new ZipError('broken central directory')
  const madeBy = buf.readUInt16LE(at + 4) >> 8
  const nameLen = buf.readUInt16LE(at + 28)
  const next = at + 46 + nameLen + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32)
  if (next > buf.length) throw new ZipError('broken central directory')
  const external = buf.readUInt32LE(at + 38)
  const header: Header = {
    name: buf.toString('utf8', at + 46, at + 46 + nameLen), flags: buf.readUInt16LE(at + 8), method: buf.readUInt16LE(at + 10),
    crc: buf.readUInt32LE(at + 16), packed: buf.readUInt32LE(at + 20), size: buf.readUInt32LE(at + 24), offset: buf.readUInt32LE(at + 42),
    mode: madeBy === 3 ? external >>> 16 : 0
  }
  return { header, next }
}

function checkHeader(h: Header): void {
  const what = JSON.stringify(h.name)
  if (!safeName(h.name)) throw new ZipError(`unsafe path ${what}`)
  if (h.flags & 0x41) throw new ZipError(`encrypted entry ${what}`)
  if ((h.mode & 0o170000) === 0o120000) throw new ZipError(`symlink ${what}`)
  if (ARCHIVE.test(h.name)) throw new ZipError(`nested archive ${what}`)
  if (h.size === 0xffffffff || h.packed === 0xffffffff || h.offset === 0xffffffff) throw new ZipError('ZIP64 archives are not supported')
  if (h.method !== 0 && h.method !== 8) throw new ZipError(`unsupported compression in ${what}`)
  if (h.packed > 0 && h.size / h.packed > ZIP_LIMITS.ratio) throw new ZipError(`${what} compresses more than ${ZIP_LIMITS.ratio}:1`)
}

/** Every entry of the archive's central directory, checked. */
export function listZip(buf: Buffer): Header[] {
  if (buf.length > ZIP_LIMITS.zipBytes) throw new ZipError(`larger than ${ZIP_LIMITS.zipBytes / 1024} KiB`)
  const end = findEnd(buf)
  if (buf.readUInt16LE(end + 4) !== 0 || buf.readUInt16LE(end + 6) !== 0) throw new ZipError('multi-disk archives are not supported')
  const count = buf.readUInt16LE(end + 10)
  if (count === 0xffff) throw new ZipError('ZIP64 archives are not supported')
  if (count > ZIP_LIMITS.entries) throw new ZipError(`more than ${ZIP_LIMITS.entries} entries`)
  const headers: Header[] = []
  const names = new Set<string>()
  let at = buf.readUInt32LE(end + 16)
  let total = 0
  for (let i = 0; i < count; i++) {
    const { header, next } = readHeader(buf, at)
    checkHeader(header)
    if (names.has(header.name)) throw new ZipError(`duplicate entry ${JSON.stringify(header.name)}`)
    names.add(header.name)
    total += header.size
    if (total > ZIP_LIMITS.totalBytes) throw new ZipError(`more than ${ZIP_LIMITS.totalBytes / 1024 / 1024} MiB uncompressed`)
    headers.push(header)
    at = next
  }
  return headers
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

export function crc32(data: Buffer): number {
  let c = 0xffffffff
  for (const byte of data) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function extract(buf: Buffer, h: Header): Buffer {
  const at = h.offset
  if (at + 30 > buf.length || buf.readUInt32LE(at) !== LOCAL) throw new ZipError(`broken entry ${JSON.stringify(h.name)}`)
  const start = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28)
  if (start + h.packed > buf.length) throw new ZipError(`truncated entry ${JSON.stringify(h.name)}`)
  const raw = buf.subarray(start, start + h.packed)
  let data: Buffer
  try {
    data = h.method === 0 ? Buffer.from(raw) : inflateRawSync(raw, { maxOutputLength: Math.max(1, h.size) })
  } catch {
    throw new ZipError(`${JSON.stringify(h.name)} does not inflate to its declared size`)
  }
  if (data.length !== h.size) throw new ZipError(`${JSON.stringify(h.name)} does not match its declared size`)
  if (crc32(data) !== h.crc) throw new ZipError(`${JSON.stringify(h.name)} is corrupt (CRC)`)
  if (data.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))) throw new ZipError(`nested archive ${JSON.stringify(h.name)}`)
  return data
}

/**
 * Reads the archive in `buf`: the entries `want(name)` accepts are inflated, the other files are
 * named in `skipped` (folders are left out). Throws ZipError on anything unsafe or broken.
 */
export function readZip(buf: Buffer, want: (name: string) => boolean): { entries: ZipEntry[]; skipped: string[] } {
  const entries: ZipEntry[] = []
  const skipped: string[] = []
  for (const h of listZip(buf)) {
    if (h.name.endsWith('/')) continue
    if (want(h.name)) entries.push({ name: h.name, data: extract(buf, h) })
    else skipped.push(h.name)
  }
  return { entries, skipped }
}
