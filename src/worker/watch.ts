// Watches the vault's TaskMem/ and Projects/ folders and calls back, debounced, when a note
// changes. TaskMem's own state folder (.tm/), temp files and sync-conflict copies are ignored.
// A folder that is a symlink to somewhere outside the vault's real path is not watched.
import { realpathSync, watch, type FSWatcher } from 'node:fs'
import { join, sep } from 'node:path'

export const QUIET_MS = 800
export const MAX_WAIT_MS = 4_000

export function relevant(filename: string | null): boolean {
  if (!filename) return true
  const name = filename.replace(/\\/g, '/')
  if (!name.endsWith('.md')) return false
  if (name.split('/').some((part) => part.startsWith('.'))) return false
  return !name.includes('.sync-conflict-')
}

export type Debounced = { trigger(): void; dispose(): void }

/** Calls `fn` once things go quiet for `quiet` ms, and at least every `maxWait` ms while busy. */
export function debounce(fn: () => void, quiet = QUIET_MS, maxWait = MAX_WAIT_MS): Debounced {
  let timer: ReturnType<typeof setTimeout> | null = null
  let first = 0
  const fire = () => {
    timer = null
    first = 0
    fn()
  }
  return {
    trigger() {
      const now = Date.now()
      if (!first) first = now
      if (timer) clearTimeout(timer)
      timer = setTimeout(fire, Math.max(0, Math.min(quiet, first + maxWait - now)))
    },
    dispose() {
      if (timer) clearTimeout(timer)
      timer = null
    }
  }
}

/** `folder` of `vault` by its real path when that stays inside the vault's real path, else null (throws when missing). */
export function watchRoot(vault: string, folder: string): string | null {
  const root = realpathSync(vault)
  const real = realpathSync(join(vault, folder))
  return real.startsWith(root.endsWith(sep) ? root : root + sep) ? real : null
}

/** Starts watching; returns a function that stops it. Folders that cannot be watched are skipped. */
export function watchVault(vault: string, onChange: () => void, log: (message: string) => void): () => void {
  const pending = debounce(onChange)
  const watchers: FSWatcher[] = []
  for (const folder of ['TaskMem', 'Projects']) {
    try {
      const root = watchRoot(vault, folder)
      if (!root) {
        log(`watch ${folder}: not watched, it leads outside the vault`)
        continue
      }
      const watcher = watch(root, { recursive: true }, (_event, filename) => {
        if (relevant(filename ? String(filename) : null)) pending.trigger()
      })
      watcher.on('error', (error) => log(`watch ${folder}: ${error.message}`))
      watchers.push(watcher)
    } catch (error) {
      log(`watch ${folder}: ${(error as Error).message}`)
    }
  }
  return () => {
    pending.dispose()
    for (const watcher of watchers) watcher.close()
  }
}
