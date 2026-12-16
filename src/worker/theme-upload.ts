// The theme drawer's file picker reads a .zip in the panel and sends it here in base64 parts
// (a panel message may carry 64 KiB, a package may be 1 MiB itself). Parts are kept in
// memory until the last one arrives, then the whole zip goes to ThemeImporter.importBytes.
import type { ThemeAddInput, ThemeImportResult } from '../protocol'
import { ZIP_LIMITS, ZipError } from './zip'

/**
 * Base64 characters in one part; the panel sends parts of this size (the last may be shorter).
 * Orca's panel bridge refuses a panel message over 64 KiB (`too_large`), so a part stays at half
 * that (SAVED SETS v2; 256 KiB parts failed for any package over ~48 KiB).
 */
export const PART_CHARS = 32 * 1024
const MAX_PARTS = Math.ceil(Math.ceil(ZIP_LIMITS.zipBytes / 3) * 4 / PART_CHARS)
const MAX_UPLOADS = 4
const EXPIRE_MS = 60_000

type Upload = { name: string; parts: string[]; count: number; chars: number; at: number }
type Importer = { importBytes(name: string, bytes: Buffer): Promise<ThemeImportResult> }

export class ThemeUploads {
  private readonly uploads = new Map<string, Upload>()

  constructor(private readonly importer: Importer, private readonly now = () => Date.now()) {}

  /** One part; resolves to `{ received }` until the last part, then to the import's result. */
  async add(input: ThemeAddInput): Promise<ThemeImportResult | { received: number }> {
    const { upload: id, name, part, parts, data } = check(input)
    this.expire()
    let upload = this.uploads.get(id)
    if (!upload) {
      if (part !== 0) throw new ZipError('upload: the first part is missing; pick the file again')
      if (this.uploads.size >= MAX_UPLOADS) throw new ZipError('upload: too many uploads at once')
      upload = { name, parts: new Array<string>(parts), count: 0, chars: 0, at: this.now() }
      this.uploads.set(id, upload)
    }
    if (upload.parts.length !== parts || upload.name !== name) return this.drop(id, 'upload: parts do not match')
    if (upload.parts[part] === undefined) {
      upload.parts[part] = data
      upload.count++
      upload.chars += data.length
    }
    if (upload.chars > Math.ceil(ZIP_LIMITS.zipBytes / 3) * 4 + 4) return this.drop(id, `larger than ${ZIP_LIMITS.zipBytes / 1024} KiB`)
    if (upload.count < parts) return { received: upload.count }
    this.uploads.delete(id)
    return this.importer.importBytes(name, Buffer.from(upload.parts.join(''), 'base64'))
  }

  private drop(id: string, message: string): never {
    this.uploads.delete(id)
    throw new ZipError(message)
  }

  private expire(): void {
    for (const [id, upload] of this.uploads) if (this.now() - upload.at > EXPIRE_MS) this.uploads.delete(id)
  }
}

function check(input: ThemeAddInput): ThemeAddInput {
  const { upload, name, part, parts, data } = input ?? ({} as ThemeAddInput)
  if (typeof upload !== 'string' || !/^[\w-]{1,40}$/.test(upload)) throw new ZipError('upload: bad id')
  if (typeof name !== 'string' || !name || name.length > 255) throw new ZipError('upload: bad file name')
  if (!Number.isInteger(parts) || parts < 1 || parts > MAX_PARTS) throw new ZipError(`larger than ${ZIP_LIMITS.zipBytes / 1024} KiB`)
  if (!Number.isInteger(part) || part < 0 || part >= parts) throw new ZipError('upload: bad part number')
  if (typeof data !== 'string' || data.length > PART_CHARS || !/^[A-Za-z0-9+/]*={0,2}$/.test(data)) throw new ZipError('upload: bad data')
  return { upload, name, part, parts, data }
}
