// Reads one note's text for the note view. Read-only, and only files whose real path (symlinks
// resolved) is inside the vault's real path.
import { readFile, realpath, stat } from 'node:fs/promises'
import { resolve, sep } from 'node:path'

export const BODY_CAP = 60_000
export const FRONT_CAP = 8_000
const FILE_CAP = 2 * 1024 * 1024

export type NoteText = { body: string; front: string; truncated: boolean }

/** `rel` resolved inside `vault`, or null when it would leave it. */
export function insideVault(vault: string, rel: string): string | null {
  const root = resolve(vault)
  const full = resolve(root, rel)
  return full.startsWith(root + sep) ? full : null
}

/** The real path of `rel` in `vault`, or null when it, or a symlink on the way, leads outside the vault's real path. */
export async function realInsideVault(vault: string, rel: string): Promise<string | null> {
  const full = insideVault(vault, rel)
  if (!full) return null
  const [root, real] = await Promise.all([realpath(vault), realpath(full)])
  return real.startsWith(root.endsWith(sep) ? root : root + sep) ? real : null
}

export function splitFrontmatter(text: string): { front: string; body: string } {
  const normalised = text.replace(/^﻿/, '').replace(/\r\n/g, '\n')
  if (!normalised.startsWith('---\n')) return { front: '', body: normalised }
  const end = normalised.indexOf('\n---', 4)
  if (end < 0) return { front: '', body: normalised }
  const after = normalised.indexOf('\n', end + 4)
  return {
    front: normalised.slice(4, end),
    body: after < 0 ? '' : normalised.slice(after + 1)
  }
}

export async function readNote(vault: string, rel: string): Promise<NoteText> {
  const full = rel.endsWith('.md') ? await realInsideVault(vault, rel) : null
  if (!full) throw new Error('not a note inside the vault')
  const info = await stat(full)
  if (!info.isFile()) throw new Error('not a file')
  if (info.size > FILE_CAP) throw new Error('note is too large to show')
  const { front, body } = splitFrontmatter(await readFile(full, 'utf8'))
  const truncated = body.length > BODY_CAP || front.length > FRONT_CAP
  return { body: body.slice(0, BODY_CAP), front: front.slice(0, FRONT_CAP), truncated }
}
