// The Health checklist's words (no DOM, so Node tests read them): for each check that is not go, what it
// means in one or two plain sentences and how to fix it. Steps are `{ text }`, or `{ text, cmd }` with a
// command to copy. Commands are fixed TaskMem commands without paths; agent setup fixes come from
// setup-model.js (fixFor), the same table the agent rows always used.

const step = (text, cmd) => (cmd ? { text, cmd } : { text })
const RECHECK = step('Then refresh the panel to check again.')
const UPDATE = [step('Update TaskMem on the machine that holds the vault (see TaskMem\'s README, "Updating").'), RECHECK]

/** Memory problem codes (health-model.js HEALTH_CODES): short name, the value's unit, meaning and fix. */
export const MEMORY = {
  dead_link: {
    name: 'Dead links', unit: 'dead',
    means: 'These facts link to notes or ids that do not exist: renamed, archived or never made. An agent that follows the link finds nothing.',
    fix: [step('Open a fact below and correct the link or remove it (an agent can do it with memory_update).'), step('List them all in a terminal:', 'tm memory health')]
  },
  missing_path: {
    name: 'Missing files', unit: 'missing',
    means: 'These facts name local files or folders that no longer exist where the vault is read. The file moved, or the fact is out of date.',
    fix: [step('Open a fact below and check the path it names.'),
      step('If the file moved, update the fact; if the fact is obsolete, supersede or archive it with TaskMem.'),
      step('List them all in a terminal:', 'tm memory health')]
  },
  superseded_ref: {
    name: 'Superseded refs', unit: 'stale',
    means: 'These facts cite a fact that a newer one replaced, so they point at old knowledge.',
    fix: [step('Open a fact below and point the citation at the newer fact (memory_update).'), step('List them all in a terminal:', 'tm memory health')]
  },
  duplicate: {
    name: 'Duplicates', unit: 'found',
    means: 'Two facts of the same realm have the same title or text. Agents may read one and miss changes to the other.',
    fix: [step('Keep one: add the merged text as a new fact that supersedes the other (memory_add with supersedes).'), step('List them all in a terminal:', 'tm memory health')]
  },
  closed_target: {
    name: 'Closed links', unit: 'to review',
    means: 'These facts link to done, cancelled or archived work. That is often fine; worth a look when you pass by.',
    fix: [step('If a link no longer helps, remove it from the fact; otherwise leave it.')]
  }
}

/** A code from a newer TaskMem: its own words, and TaskMem's list to read. */
export function memoryWords(code, info) {
  return MEMORY[code] ?? {
    name: info.label, unit: 'found',
    means: info.hint || 'A problem type from a newer TaskMem than this TRAM Kit knows.',
    fix: [step('See what TaskMem reports:', 'tm memory health')]
  }
}

export const WORDS = {
  healthOld: { means: 'This TaskMem does not run the memory health check (it needs tram.graph/1.2).', fix: UPDATE },
  unchecked: {
    means: 'Some facts name paths on another machine, so this check could not look at them.',
    fix: [step('Run the check on that machine:', 'tm memory health')]
  },
  agentsOld: { means: 'This TaskMem does not report how the AI clients are set up (it needs tram.graph/1.4).', fix: UPDATE },
  agentsFailed: {
    means: 'TaskMem tried to check the AI clients\' setup and could not.',
    fix: [step('See why in a terminal on the machine that holds the vault:', 'tm doctor --agents'), RECHECK]
  },
  agentsNone: {
    means: 'TaskMem found no AI client set up for it on the machine that holds the vault, so no agent records its work here.',
    fix: [step('Set up Claude Code (or --client codex, --client antigravity):', 'tm hooks install --client claude'), RECHECK]
  },
  graphOld: {
    means: 'The vault\'s TaskMem is older than this TRAM Kit, so some checks (such as agent setup) are missing.',
    fix: UPDATE
  },
  graphNone: { means: 'The export did not say which graph format it uses.', fix: UPDATE },
  export: {
    means: 'TaskMem could not read some notes cleanly, or some links point to no note. Those notes may be missing from the panel.',
    fix: [step('Check the vault in a terminal:', 'tm validate'), step('Fix the notes it names (an agent can help), then refresh.')]
  }
}

/** A client that is not ready: why it matters, and its check lines as steps (fix command or step to take). */
export function agentWords(name, lines) {
  const steps = lines.filter((l) => l.fix).map((l) => step(`${l.label}: ${l.text}.${l.fix.kind === 'step' ? ` ${l.fix.text}` : ''}`, l.fix.kind === 'cmd' ? l.fix.text : null))
  return {
    means: `${name} is missing part of TaskMem's setup, so its sessions may not be recorded or may go to another vault.`,
    fix: steps.some((s) => /new .* session/.test(s.text)) ? steps : [...steps, step(`Then start a new ${name} session so it loads the change.`)]
  }
}

/** A vault split: agents write elsewhere (warning, W1) or tm-route sends new agents elsewhere (notice, W2). */
export function splitWords(level, shown) {
  const side = shown === 'remote' ? 'remote' : 'local'
  const means = level === 'warning'
    ? 'Agents write their TaskMem sessions to another vault than the one this panel shows, so their work does not appear here.'
    : 'tm-route sends new agents on this computer to another vault than the one this panel shows.'
  return {
    means,
    fix: [step('Show the vault they use: press the other vault button in the header (monitor: this computer, server: SSH host).'),
      step('Or send new agents to the shown vault, then start new agent sessions:', `tm-route mode ${side}`)]
  }
}
