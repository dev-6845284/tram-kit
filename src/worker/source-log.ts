// A visible record of which TaskMem command, vault and SSH host the worker uses. The panel can
// write the settings that choose them (see guard.ts), so the worker does not change them silently:
// the first use of each value goes to the plugin log, and a change from one value to another, while
// the worker runs, goes to the plugin log and stays in the status line until Orca restarts the worker.
// The panel cannot remove the worker's own log lines (`orca plugin logs`).

export type SourceUse = { tmPath: string; vault: string; sshHost: string }

const LABELS = {
  local: { tmPath: 'TaskMem command', vault: 'vault', sshHost: 'SSH host' },
  remote: { tmPath: 'TaskMem command on the SSH host', vault: 'vault on the SSH host', sshHost: 'SSH host' }
} as const

type Key = keyof SourceUse

/** "HH:MM" of `date` in local time. */
function clock(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

export class SourceLog {
  private readonly seen = new Map<string, string>()
  private changes: string[] = []

  constructor(private readonly log: (message: string) => void, private readonly now: () => Date = () => new Date()) {}

  /** Records the source about to be read; logs first uses and changes. */
  use(source: SourceUse): void {
    const side = source.sshHost ? 'remote' : 'local'
    const keys: Key[] = side === 'remote' ? ['sshHost', 'tmPath', 'vault'] : ['tmPath', 'vault']
    const changed: string[] = []
    for (const key of keys) {
      const id = `${side}.${key}`
      const value = source[key]
      const before = this.seen.get(id)
      if (before === value) continue
      this.seen.set(id, value)
      const label = LABELS[side][key]
      if (before === undefined) this.log(`source: ${label} ${JSON.stringify(value)}`)
      else {
        this.log(`source changed: ${label} ${JSON.stringify(before)} -> ${JSON.stringify(value)}`)
        changed.push(label)
      }
    }
    if (changed.length) this.changes = [`${changed.join(', ')} changed at ${clock(this.now())}`, ...this.changes].slice(0, 3)
  }

  /** The status line's note, '' while nothing changed: the latest changes, newest first. */
  get notice(): string {
    return this.changes.length ? `${this.changes.join('; ')} (see the plugin log)` : ''
  }
}
