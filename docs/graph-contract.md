# Graph contract `tram.graph/1`

Current minor: `tram.graph/1.4` (1.1 added `host`, 1.2 memory `health`, 1.3 task claims, 1.4 `producer.os` and
`producer.agents`; see Versions).

What `tm export graph` (TaskMem) prints and what the TRAM Kit worker reads. TaskMem owns the
vocabulary; the plugin consumes this contract only and never parses the vault's frontmatter rules
itself. `src/contract.ts` mirrors it in TypeScript.

## Command

```sh
TASKMEM_VAULT=<vault> tm export graph [--realm R]... [--archived] [--pretty] [--no-health]
```

- Read-only and files-only: it uses `vault.load()` and the task index, never the dotpm API, never
  the journal or the lock, and it never bumps `last_used`.
- `--realm R` (repeatable) keeps only nodes of those realms (`global` is not added implicitly).
  Without it, every realm is exported.
- `--archived` also exports archived notes (memory notes in an archive state or folder, tasks in
  `_tasks/Archive/`, archived projects). Default: left out.
- Prints one JSON document on stdout (compact unless `--pretty`), exit 0. Errors use tm's usual
  JSON error envelope on stderr and a non-zero exit.
- Note bodies are never exported: titles and a few frontmatter fields only. The 1.2 `health` problems quote
  only link targets and paths from a fact's body.
- `--no-health` (1.2) skips the memory health check: no `health` fields and no `stats.health`.

## Document

```jsonc
{
  "contract": "tram.graph/1.3",
  "producer": { "taskmem": "…", "contract": "taskmem.contract/1.1", "vault_version": 1, "host": "host-a" },
  "generated": "2026-12-11T10:40:00Z",   // UTC, seconds
  "scope": { "realms": ["taskmem"], "archived": false },  // realms: null when not filtered
  "realms": ["global", "taskmem"],        // realm names present in `nodes`, sorted
  "nodes": [ /* Node */ ],
  "edges": [ /* Edge */ ],
  "stats": { "nodes": 1020, "edges": 1647, "unresolved": 0, "ms": 910 },
  "warnings": [{ "code": "W_PARSE_ERROR", "path": "TaskMem/…" }]  // codes: W_DUPLICATE_BASENAME,
                                          // W_PARSE_ERROR, W_SYNC_CONFLICT, W_NO_ID, W_TREE_CYCLE
}
```

### Node

| Field | Type | Meaning |
| --- | --- | --- |
| `key` | string | Stable id. A tm note's basename (`fact-…-ieongv`), or `pm:<id>` for a project, wave or task note. |
| `kind` | string | `realm` `core` `trunk` `branch` `fact` `summary` `tsummary` `session` `sub` (memory and sessions), or `project` `wave` `task` (task store). |
| `state` | string | The tm `state`, or a task's `status` (`todo`, `in-progress`, `done`, `cancelled`, …). Projects and waves have no status: `active` or `archived`. |
| `realm` | string \| null | Realm name. Task-store notes get the realm whose `task_cores` lists their core (via the wave chain); null if none. |
| `title` | string | Note title. |
| `path` | string | Vault-relative path of the note file (forward slashes). |
| `created` | string \| null | ISO date or datetime as stored. |
| `updated` | string \| null | ISO date or datetime as stored (`updatedAt` for task notes). |
| `archived` | boolean | |
| `tree_parent` | string \| null | Key of the node's parent in the hierarchy forest (see Tree); null for a root. |
| `depth` | integer | 0 for roots. |
| `order` | integer | Sibling order under `tree_parent` (task `position`; 0 when the note has none). |
| `role` | string? | Tasks: `branch` (tag `tm/branch`) or `leaf` (`tm/leaf`). |
| `progress` | number? | Tasks: 0–100. |
| `priority` | string? | Tasks. |
| `size` | string? | Tasks: tm-scope size (`S`, `M`, `L`, `XL`). |
| `type` | string? | Facts: `project`, `feedback`, `reference`, `user`. |
| `ai`, `client` | string? | Sessions and subs. |
| `host` | string? | Sessions and subs (1.1): the host name of the machine the agent runs on. Absent in /1 and when older hooks wrote the session. |
| `heartbeat` | string? | Sessions and subs: last heartbeat, ISO. |
| `session_id` | string? | Sessions and subs: the AI client's session id (Claude Code session UUID); matches Orca's agent `sessionId`. |
| `ended` | string? | Sessions and subs: when the session ended, ISO; absent while live. |
| `agent_type` | string? | Subs: the sub-agent type. |
| `health` | Problem[]? | Active facts (1.2): what `tm memory health` found (see Memory health). Absent when nothing. |
| `lease_until` | string? | 1.3. Sessions and subs: when the node's task claim lease ends, ISO UTC (absent while it holds no task, or for a claim made before 1.3). Tasks: the latest lease end of its holders (absent when a holder has no lease). |
| `holder` | string? | Tasks (1.3): key of the session or sub node whose claim stands (the higher claim generation, then the earlier claim). |
| `holders` | string[]? | Tasks (1.3): every live holder, when more than one (a sub-agent sharing its session's task, or a double claim). |
| `holder_active` | string? | Tasks (1.3): the holders' newest heartbeat, ISO. |
| `reserved_until` | string? | Tasks (1.3): when a handoff reservation (`tm task reserve`) expires, ISO UTC. |

Optional fields are left out when empty.

### Producer

Optional in /1 (additive), required in the reserved /2: who made the document.

| Field | Type | Meaning |
| --- | --- | --- |
| `taskmem` | string? | TaskMem version. |
| `contract` | string? | TaskMem's MCP/CLI contract (`taskmem.contract/1.1`). |
| `vault_version` | integer \| null | The vault's recorded version; null when the vault has no record. |
| `host` | string? | 1.1: the host name of the machine the vault was read on (Python `socket.gethostname()`). Not the agent's machine: that is a session node's `host`. |

Host names are compared on their first DNS label, case-insensitively: Python's `gethostname` and Node's
`os.hostname` may differ in case or in the domain part. The vault-split warning (`src/worker/split.ts`) compares a
session node's `host` with this computer's `os.hostname()`.

### Memory health (1.2)

TaskMem checks every active fact (`tm memory health`); the plugin only groups and shows the result, read-only.
A Problem is `{ "code", "severity", "target", "detail" }`:

| `code` | `severity` | Meaning |
| --- | --- | --- |
| `dead_link` | warning | A body wikilink (outside code), a cited memory id or a frontmatter link resolves to no note. |
| `missing_path` | warning | A local absolute path quoted in the body does not exist on the machine the vault is read on. |
| `superseded_ref` | warning | The body cites a superseded fact (not counted for the fact that replaced it). |
| `duplicate` | warning | Another active fact of the realm has the same title or body. |
| `closed_target` | info | The body links to a done, cancelled or archived task or an archived memory note. |

`target` is the link target, path or other fact key; `detail` is one line for people. A reader shows an
unknown code as is. `stats.health` (present when the check ran) is
`{ "facts", "flagged", "problems", "by_code": { code: n }, "unchecked_paths" }`: `unchecked_paths` counts
paths that look like another machine's (another user's home, a drive path on Linux) and were not checked.

### Producer agents (1.4)

`producer.os` is the producing host's OS (`linux`, `darwin`, `windows`); it picks the shape of a fix command.
`producer.agents` lists the AI clients TaskMem found on that host and how their TaskMem setup checks out.
Absent: an older TaskMem (TRAM's Health tab shows *Agent setup: not reported*). `null`: the check failed (TRAM says so in one line).

```jsonc
"agents": [{
  "client": "codex",                       // claude-code | codex | antigravity (as node.client)
  "detected": ["cli", "config"],           // why it is listed: cli | config | hooks_seen | sessions
  "last_seen": "2026-12-13T13:06:03Z",     // newest hook activity of this client on this host, or null
  "checks": [
    { "id": "mcp", "status": "ok" },
    { "id": "hooks", "status": "outdated", "detail": "tm_missing", "fix": "codex.hooks" },
    { "id": "hook_trust", "status": "missing", "detail": "untrusted", "fix": "codex.trust" }
  ]
}]
```

- `status`: `ok | missing | outdated | unknown | n/a` (`n/a`: the client has no such feature).
- `detail` is a closed enum, never free text: hooks `tm_missing | other_vault | partial | routed | remote`;
  trust `untrusted | modified | disabled | hash_rules_changed`; skill `linked | copy | broken_link`;
  mcp `disabled | other_vault | cmd_missing`.
- `fix` is present only when status is `missing` or `outdated`: an id `client.check` from a fixed table.
  TRAM maps it to a path-free command (`panel/tram/setup-model.js`) and counts one *step left* per fix.
  An id TRAM does not know becomes `tm doctor --agents --fix-hint <id>`.
- **No paths, commands, env values, hashes or tokens** appear in the block. The TRAM worker
  (`src/worker/agents.ts`) still drops anything that is not a known client, status or lower-case word, so
  free text never reaches the panel.

### Edge

| Field | Type | Meaning |
| --- | --- | --- |
| `source` | string | Node key holding the link. |
| `target` | string | Node key it points to. |
| `type` | string | The frontmatter field the link comes from: `up`, `core`, `realm`, `task_cores`, `supersedes`, `summary`, `covers`, `task`, `wave`, `parent`, `projectId`, `parentId`, `dependencies`, … |
| `tree` | boolean | True for the one edge joining a node to its `tree_parent`. It may point either way: `task_cores` runs parent → child. |

- Every link field declared with `x-link` in `taskmem/schema/v1/*.json` is emitted, plus the task
  store's `projectId`, `parentId` and `dependencies`.
- Each relation is emitted once. Links with `x-link.direction` `up` or `side` are always emitted.
  A `down` link (`memory_core`, `task_cores`, `covers`, `task`, `wave`, `taskIds`, `subtaskIds`) is
  emitted only when no `up`/`side` edge already joins the same two nodes, so `taskIds` and
  `subtaskIds` disappear behind `projectId`/`parentId`, while `task_cores` (realm → project) and a
  session's `task` stay. `superseded_by` is dropped (its pair is `supersedes`). A sub links its
  session by both `up` and `parent`; both are emitted.
- Task `size` and `role` come from the tags (`tm/size-*`, `tm/branch`, `tm/leaf`). `order` is the
  task's index in its parent's `subtaskIds`, else its project's `taskIds`, else 0.
- An edge whose target is not in `nodes` (filtered out, archived, or unresolved) is dropped;
  unresolved targets are counted in `stats.unresolved`.

## Tree

One forest over all exported nodes, used by the tree panel and for radial layout hints:

- realm → core → trunk → branch → fact (by `up`); summaries under their `up`.
- realm (or an active trunk) → project listed in its `task_cores` → project/wave (`parent` chain) → task
  (`projectId`) → subtask (`parentId`); a task summary (`tsummary`) under its `up`.
- session → the task it holds (`task`), else its realm (`up`); sub → its parent session or sub.
- A node whose parent is missing from the export becomes a root (`tree_parent: null`); for example
  the first open wave after an archived one, when `--archived` is off.
- Waves chain through `parent`, so the forest can be deep (14 levels on a real vault). Viewers may
  show a project's waves flat, in chain order.
- Sibling order: `order`, then kind rank, then title.

## Versions

The contract string is `tram.graph/<major>` or `tram.graph/<major>.<minor>`. A minor version only adds fields;
the reader ignores unknown fields and the minor number. `checkDoc` in `src/contract.ts` is the one place that
checks the version (TaskMem design: `docs/vault-upgrade-design.md` §4.3 in the TaskMem repo).

- **Accepted majors: 1 and 2.** TaskMem exports `tram.graph/1.3` (TaskMem branch `task-lock`; `tram.graph/1.2`
  from `memory-health`, `tram.graph/1.1` from `6ccf6af`, `tram.graph/1` before it), with the optional `producer: { taskmem, contract, vault_version, host }` block. Later 1.3 producers (TaskMem contract 1.4) may add `producer.tool_lease_hook` (boolean or null): whether the producing host's Claude Code user settings have TaskMem's PreToolUse hook (`tm hooks install --tool-lease`); null when unreadable, absent means unknown. The note view shows it as *Long-tool lease*.
- **Minors are additive only**: a minor adds optional fields and never removes, renames or retypes one, so a /1
  reader reads every 1.x. `tram.graph/1.1` added `host` on session and sub nodes and `producer.host`. Without
  them (a /1 export, or sessions written by older hooks) the plugin keeps its /1 behaviour. `tram.graph/1.2`
  added `health` on active fact nodes and `stats.health`; without `stats.health` the Health tab says that
  TaskMem needs an update. `tram.graph/1.3` added the task claim fields (`holder`, `holders`, `holder_active`,
  `lease_until`, `reserved_until`); the note view and the to-do list show them read-only, and an older export
  just shows no claim line. The export is a snapshot: the panel compares lease ends with its own clock.
  `tram.graph/1.4` added `producer.os` and `producer.agents` (agent setup checks, above); the Health tab's
  Agents group shows them; with an older export it says they are not reported.
- **`tram.graph/2` (reserved)**: the same node and edge shapes as /1, with `producer` required and three
  relaxations: `scope`, `stats` and `warnings` may be absent (the reader fills `{realms: null, archived:
  false}`, counts from `nodes`/`edges`, and `[]`; `realms` is derived from the nodes when absent), and a node
  `kind` may be any string. So TaskMem can move to /2 without a TRAM Kit release in lock step.
- **A newer major** (3 and up): the panel shows `this vault's graph export is tram.graph/3, newer than this TRAM
  Kit reads (tram.graph/1-2): update TRAM Kit`. An older one (0) says `update TaskMem`; anything that is not
  `tram.graph/…` is an `unsupported contract`.
