// The vault setting (`source`) changing: one log line per switch, `vault switch <old> -> <new>`,
// with what triggered it when the panel says so (its vault buttons or the Undo of its notice pass
// the click's kind and `isTrusted` along with `tram.config`). Only the setting's values are logged.
import type { SourceMode, SwitchTrigger } from '../protocol'

/** How long a trigger the panel passed waits for the setting change it announced. */
export const TRIGGER_WAIT_MS = 10_000

const MODES: readonly string[] = ['auto', 'local', 'remote']
const KINDS: readonly string[] = ['pointer', 'keyboard', 'undo']

/** A known setting value, else 'unknown' (the log never carries free text). */
export function modeName(value: unknown): string {
  return typeof value === 'string' && MODES.includes(value) ? value : 'unknown'
}

/** The trigger a panel sent, checked: a known kind and a boolean, else null. */
export function readTrigger(value: unknown): SwitchTrigger | null {
  const t = value as Partial<SwitchTrigger> | null
  return t && typeof t === 'object' && typeof t.kind === 'string' && KINDS.includes(t.kind) && typeof t.trusted === 'boolean'
    ? { kind: t.kind, trusted: t.trusted } : null
}

export class VaultSwitchLog {
  private current: string | null = null
  private expected: { source: string; trigger: SwitchTrigger; at: number } | null = null

  constructor(private readonly log: (message: string) => void, private readonly clock: () => number = Date.now) {}

  /** The setting's value at start (no line). */
  prime(value: unknown): void {
    this.current = modeName(value)
  }

  /** The panel is about to set `source`; `trigger` says how the person asked for it. */
  expect(source: SourceMode, trigger: SwitchTrigger): void {
    this.expected = { source, trigger, at: this.clock() }
  }

  /** The setting changed to `value`: logs the switch (not a write of the same value). */
  changed(value: unknown): void {
    const next = modeName(value)
    const old = this.current ?? 'unknown'
    this.current = next
    if (old === next) return
    const e = this.expected
    this.expected = null
    const fromPanel = e && e.source === next && this.clock() - e.at <= TRIGGER_WAIT_MS
    const how = fromPanel ? `panel ${e.trigger.kind}, ${e.trigger.trusted ? 'trusted' : 'untrusted'}` : 'not from the panel'
    this.log(`vault switch ${old} -> ${next} (${how})`)
  }
}
