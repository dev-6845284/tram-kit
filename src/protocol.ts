// The panel <-> worker contract, declared once: the panels and src/worker/* read it.
import type { GraphEdge, GraphNode } from './contract'
import type { AgentsView } from './worker/agents'
import type { ProducerView } from './worker/producer'

export type Phase = 'unconfigured' | 'loading' | 'ready' | 'error'

/** Which vault to read: follow the focused workspace's host, this computer, or the SSH host. */
export type SourceMode = 'auto' | 'local' | 'remote'

/** How the person switched the vault in the panel: a vault button by pointer or keyboard, or the notice's Undo; `trusted` is the event's `isTrusted`. */
export type SwitchTrigger = { kind: 'pointer' | 'keyboard' | 'undo'; trusted: boolean }

export type Config = {
  source: SourceMode
  /** This computer: the `tm` executable, or '' to search PATH, ~/.local/bin and tm-route's venv. */
  tmPath: string
  /** This computer: the vault folder (holds TaskMem/), or '' for tm-route's or a common place. */
  vault: string
  /** Comma-separated realm names to export; '' exports every realm. */
  realms: string
  /** SSH host (`user@host` or a ~/.ssh/config alias) with the other vault; '' = none. */
  sshHost: string
  /** On the SSH host: the `tm` executable and the vault folder. */
  remoteTmPath: string
  remoteVault: string
}

export type Status = {
  phase: Phase
  message: string
  /** The resolved paths in use (empty when not found). */
  tmPath: string
  vault: string
  /** The SSH destination in use, '' when TaskMem is read on this machine. */
  sshHost: string
  /** The setting, and the vault it resolved to ('' while unconfigured). */
  mode: SourceMode
  source: 'local' | 'remote' | ''
  /** While unconfigured: the side `tmPath` and `vault` belong to (the setup form fills that side's fields); absent otherwise. */
  side?: 'local' | 'remote'
  generated: string | null
  pages: number
  realms: string[]
  stats: { nodes: number; edges: number; unresolved: number; ms: number } | null
  warnings: string[]
  /** TaskMem agents write to another vault than the one shown (src/worker/split.ts); absent when they do not. */
  split?: Split
  /** Which of the TaskMem command, vault or SSH host changed while the worker ran, and when (src/worker/source-log.ts); absent when none did. */
  sourceChange?: string
  /** True while the panel shows the synthetic demo graph (src/worker/demo.ts), never a vault's; absent otherwise. */
  demo?: boolean
  /** Long-tool lease hook (src/worker/tool-lease.ts), from the export only; absent before the first read. */
  toolLease?: 'on' | 'off' | 'unknown'
  /** Agent setup checks (src/worker/agents.ts), from the export only; absent when TaskMem predates tram.graph/1.4. */
  agents?: AgentsView
  /** The export's graph contract and TaskMem version (src/worker/producer.ts); absent before the first read. */
  producer?: ProducerView
}

/** A vault-split warning: `warning` when agents write elsewhere now (W1), `notice` when tm-route's mode would send new ones there (W2). */
export type Split = { level: 'warning' | 'notice'; text: string }

/** Orca's agent status: `blocked` and `waiting` both mean the agent needs a person. */
export type AgentState = 'working' | 'blocked' | 'waiting' | 'done'

export type OrcaProject = { id: string; name: string }

/** What the worker learned from Orca; `workspace`/`agentStatus` false when not permitted. */
export type OrcaContextView = {
  project: OrcaProject | null
  projects: OrcaProject[]
  /** Orca agent status by AI session id (a session node's `session_id`). */
  agents: Record<string, AgentState>
  workspace: boolean
  agentStatus: boolean
  /** Where the focused workspace runs: this computer, another host Orca reaches, or unknown. */
  host: 'local' | 'remote' | null
  /** AI session id -> the name of the Orca workspace its agent runs in (src/worker/orca-links.ts); only named ones. Never ids or paths. */
  workspaces: Record<string, string>
}

export type NoteView = {
  key: string
  node: GraphNode | null
  /** Note body without frontmatter, capped; '' when unreadable. */
  body: string
  /** Raw frontmatter lines, capped. */
  front: string
  truncated: boolean
  error?: string
}

/** Copy brief: TaskMem's hand-off brief for a task (`tm task brief`), or a synthetic one in demo mode. */
export type BriefView = {
  key: string
  /** The brief's Markdown, capped; '' when it could not be made. */
  text: string
  truncated: boolean
  /** The demo's synthetic brief (src/worker/demo-brief.ts), not TaskMem's. */
  demo?: boolean
  error?: string
}

/** A theme package the worker imported (src/worker/theme-import.ts); `doc` is theme.json with SVG text inlined. */
export type ImportedTheme = {
  id: string
  name: string
  version: string
  importedAt: string
  /** The zip's file name. */
  source: string
  doc: Record<string, unknown>
  /** What the import skipped or could not resolve (the panel adds its own checks). */
  warnings: string[]
}

/** The outcome of importing a theme package (.zip). */
/** One base64 part of a .zip the theme drawer's file picker read (src/worker/theme-upload.ts). */
export type ThemeAddInput = { upload: string; name: string; part: number; parts: number; data: string }

export type ThemeImportResult = {
  ok: boolean
  at: string
  source: string
  message: string
  warnings: string[]
  id?: string
}

/** The worker's Orca self-check (src/worker/compat.ts, docs/orca-compat.md). */
export type CompatReport = {
  ok: boolean
  /** A core worker API or the host API major is gone: TRAM Kit cannot work on this Orca. */
  fatal: boolean
  host: { major: number; minor: number } | null
  problems: string[]
  /** Consented host methods this Orca does not offer, with the feature that goes without them. */
  missing: { method: string; feature: string }[]
}

/** The Motion setting (orca-plugin.json); panel/tram/motion-pref.js turns it into still or animated. */
export type MotionMode = 'auto' | 'always' | 'never'

/** The Text size setting: Follow Orca (UI zoom only), Follow editor font, or a percentage. */
export type TextSize = 'orca' | 'editor' | '90' | '100' | '110' | '125' | '150'
/** The High contrast graph setting: off, on, or follow the system (more contrast, forced colours). */
export type ContrastMode = 'off' | 'on' | 'auto'
/** The panel's display settings (src/worker/display.ts, panel/tram/display-pref.js). */
export type DisplaySettings = { textSize: TextSize; contrast: ContrastMode }

declare module 'orca' {
  interface PluginRequests {
    /** Current export state; starts the first export when none ran yet. */
    'tram.status': { output: Status }
    /** Runs the export again now. */
    'tram.refresh': { output: Status }
    /** One page of the current snapshot; `generated` guards against mixing two snapshots. */
    'tram.page': {
      input: { page: number; generated: string }
      output: { generated: string; page: number; pages: number; nodes: GraphNode[]; edges: GraphEdge[] }
    }
    /** A note's text and its node, read from the vault (read-only). */
    'tram.note': { input: { key: string }; output: NoteView }
    /** Copy brief: TaskMem's hand-off brief for a task note (read-only `tm task brief <id>`). */
    'tram.brief': { input: { key: string }; output: BriefView }
    /** Turns demo mode (synthetic data, src/worker/demo.ts) on or off; answers with the new status. */
    'tram.demo': { input: { on: boolean }; output: Status }
    /** Reads or changes the plugin's TaskMem settings; `trigger` (a vault switch from the panel) goes to the worker's log. */
    'tram.config': { input: Partial<Config> & { trigger?: SwitchTrigger }; output: Config }
    /** A panel's error, written to `orca plugin logs`. */
    'tram.log': { input: { message: string }; output: { ok: true } }
    /** The Orca project in focus, Orca's projects and agent status. */
    'tram.context': { output: OrcaContextView }
    /** Adds a theme package picked in the theme drawer, one base64 part at a time; the last part answers with the import's outcome. */
    'tram.themeAdd': { input: ThemeAddInput; output: ThemeImportResult | { received: number } }
    /** Removes an imported theme from storage. */
    'tram.themeRemove': { input: { id: string }; output: { ok: true } }
    /** The Motion setting: follow the system's reduced-motion preference, always animate, or never. */
    'tram.motion': { output: { motion: MotionMode } }
    /** The Text size and High contrast graph settings. */
    'tram.display': { output: DisplaySettings }
    /** The worker's Orca self-check from when it started. */
    'tram.compat': { output: CompatReport }
  }
  interface PluginPanelEvents {
    /** A new snapshot is ready (after a refresh or a vault change). */
    'tram.updated': Status
    /** The export state changed (loading, error, unconfigured). */
    'tram.status': Status
    /** The Vault setting changed (panel, Settings or another window): panels read it again and redraw their vault buttons. */
    'tram.source': { source: SourceMode }
    /** The Orca project in focus or an agent's status changed. */
    'tram.context': OrcaContextView
    /** A theme package was imported (or refused); the list is in storage `themes.imported`. */
    'tram.themes': ThemeImportResult
    /** The Motion setting changed. */
    'tram.motion': { motion: MotionMode }
    /** The Text size or High contrast graph setting changed. */
    'tram.display': DisplaySettings
  }
}
