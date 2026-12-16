# TRAM Kit

[![CI](https://github.com/dev-6845284/tram-kit/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/dev-6845284/tram-kit/actions/workflows/ci.yml)
[![Dependencies](https://github.com/dev-6845284/tram-kit/actions/workflows/deps.yml/badge.svg?branch=main)](https://github.com/dev-6845284/tram-kit/actions/workflows/deps.yml)
[![Latest release](https://img.shields.io/github/v/release/dev-6845284/tram-kit)](https://github.com/dev-6845284/tram-kit/releases/latest)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-green)](LICENSE)

**T**asks, **R**ecall **A**nd **M**emory: an [Orca](https://www.onorca.dev) plugin that shows what
your AI agents are working on and what they remember, as a live graph. It reads a
[TaskMem](https://github.com/dev-6845284/taskmem) vault and never writes to it.

![The TRAM panel in Orca's dark theme. Two agents pulse on the tasks they work on; a vault change moves one agent to another task and a new task fades in; clicking the agent opens its note; typing "banner" in search finds the new task and focuses it; Esc and Fit return to the whole graph.](https://github.com/dev-6845284/tram-kit/raw/readme-media/docs/media/hero.gif)

<sub>Recorded with a synthetic demo vault.</sub>

TaskMem itself (the `tm` command, its self-hosted MCP server and the agent skill) lives in the
[TaskMem repository](https://github.com/dev-6845284/taskmem). This repository is only the Orca plugin.

## Install

Needs [Orca](https://www.onorca.dev) 1.4.291 or later. TaskMem (the `tm` command and a vault) is
needed for your own data, on this computer or on an SSH host; without it you can try the demo.

```sh
orca plugin install dev-6845284/tram-kit     # on Linux: orca-ide plugin install …
```

Orca lists what the plugin asks for and prints an `--approve <fingerprint>` command. Read
[Trust and access](#trust-and-access) first, then run that command.

## First run

1. Open the **TRAM** panel from Orca's right sidebar.
2. If `tm` or the vault is not found, the panel shows a setup form. Fill in the TaskMem command and
   the vault folder (the folder that holds `TaskMem/`). The same fields are in Settings → Plugins →
   TRAM Kit.
3. No TaskMem yet? Press **Try the demo**. It shows a small synthetic graph built in memory: no
   program runs and no file is read. **Leave demo** returns to the setup form.

## Features

| | |
| --- | --- |
| ![TRAM panel in a light theme: the tree of the realm, project and waves at the top, and below it the graph of tasks, memory facts and agents linked to their tasks.](https://github.com/dev-6845284/tram-kit/raw/readme-media/docs/media/light.png) | ![TRAM panel in the dark theme with a task selected: the note pane shows its type, state, links and body, and the graph dims everything except the task and its neighbours.](https://github.com/dev-6845284/tram-kit/raw/readme-media/docs/media/dark-note.png) |
| Light theme: tree, note and graph in one panel. | Dark theme with a note selected. |
| ![The graph in the "Colour-blind safe" theme with the legend open.](https://github.com/dev-6845284/tram-kit/raw/readme-media/docs/media/colour-blind.png) | ![The TRAM panel with Text size set to 150 percent.](https://github.com/dev-6845284/tram-kit/raw/readme-media/docs/media/text-size-150.png) |
| Colour-blind safe theme with the legend. | Text size 150 %. |

![The same graph with High contrast graph off and on: on the right the links are darker and thicker and the node colours stronger.](https://github.com/dev-6845284/tram-kit/raw/readme-media/docs/media/high-contrast.png)

- **Graph.** Every task, wave, project, memory fact and agent is a node. Shape and icon show the
  type; colour shows the state. Working agents pulse, and move when they switch tasks.
- **Tree.** The TaskMem hierarchy with checkboxes that choose what the graph shows. Save ticks as
  named sets and link a set to an Orca project, so it applies when you switch to that project.
  *Realm global always selected* (on by default) keeps live agents visible.
- **Note view.** The selected note with its state, links to its neighbours and the Markdown body.
- **To-do tab.** Tasks by project and wave, with Open / In progress / Done today filters and
  search. Shows who holds a task and which Orca workspace its agent runs in.
- **Copy brief.** A button on each task copies TaskMem's hand-off brief (`tm task brief <id>`) for a
  fresh agent.
- **Health tab.** A checklist of agent setup (Claude Code, Codex, Antigravity), vault and source,
  and memory problems (dead links, missing files, duplicates). Each problem has a copyable fix
  command. TRAM only copies; you run it.
- **Filter.** Node types × states, with saved filter sets.
- **Themes.** Follow Orca's light and dark modes, two colour-blind safe themes, your own colour
  themes, or imported theme packages (`.zip`) such as
  [christmas.zip](https://github.com/dev-6845284/tram-kit/releases/latest/download/christmas.zip) and
  [big-icons.zip](https://github.com/dev-6845284/tram-kit/releases/latest/download/big-icons.zip)
  (large plain nodes for low vision). Add one with **Add theme…** in the theme drawer. To make
  one: [docs/themes.md](docs/themes.md).
- **Status bar.** `3 working · 1 waiting` for the agents Orca runs, amber while one waits for you.
  Pressing it, or **Ctrl+Shift+K** (Cmd+Shift+K on macOS), shows or hides the right sidebar.
- **Vault split warning.** A warning when your agents write to a different vault than the one the
  panel shows.
- **Palette commands.** *TRAM: Show or hide the right sidebar* and *TRAM: Open Orca Tasks*.
- Keys: `/` search, `f` fit, `?` legend and keys, Esc clear.

### Settings

Settings → Plugins → TRAM Kit:

| Setting | What it does |
| --- | --- |
| Vault | *Follow workspace* (default), *This computer* or *SSH host*. Also the three vault buttons in the panel header. |
| TaskMem command, Vault folder | Where `tm` and the vault are on this computer. Empty: found automatically (tm-route's `~/.taskmem/route.json`, PATH, common folders). |
| SSH host, and its TaskMem command and vault folder | Read a vault on another machine. Experimental: see [docs/ssh-vault.md](docs/ssh-vault.md). |
| Realms | Which realms to show. Default: all. |
| Motion | *Follow system*, *Always* or *Never*. |
| Text size | *Follow Orca*, *Follow editor font*, or 90 % to 150 %. |
| High contrast graph | *Off*, *On* or *Follow system*. Stronger labels, links and node colours. |
| Status bar | *While agents are active*, *Always* or *Off*. |

## Trust and access

When you install or update TRAM Kit, Orca lists what it asks for and waits for your approval.

**Short version:** a worker process runs `tm export graph` and `tm task brief` (both read-only) on
this computer or over SSH, reads note files inside the vault, and reads Orca's workspace and agent
status. It never writes files, makes no network requests of its own, and changes nothing in Orca.

### What each approval line is for

| Orca's line | What TRAM Kit does with it | What it never does | Code |
| --- | --- | --- | --- |
| **Full access** (shown for `execution: trusted-worker`, a `main` worker and `events`; TRAM Kit has all three) | Runs `tm export graph`, `tm task brief <id>` (when you press Copy brief) and `ssh`, all with `execFile` and no shell. Reads one note file inside the vault when you open it. Watches the vault's `TaskMem/` and `Projects/` folders. Reads `~/.taskmem/route.json`. `ssh` connects only to the host you set (or tm-route's host). Orca has no narrower mode that can start `tm` or `ssh`. | Writes no file. Makes no network request; the only connection is `ssh`. Reads no saved logins. Never uses terminals, secrets, `commands.run`, notifications, agent launch, `workspace.open` or `editor.open`. | [exporter.ts](src/worker/exporter.ts), [brief.ts](src/worker/brief.ts), [ssh.ts](src/worker/ssh.ts), [notes.ts](src/worker/notes.ts), [watch.ts](src/worker/watch.ts), [config.ts](src/worker/config.ts) |
| **"Its commands can act for you or your agents"** (shown for any declarative command, shortcut or status bar item) | *TRAM: Show or hide the right sidebar* runs Orca's `sidebar.right.toggle`; *TRAM: Open Orca Tasks* runs `view.tasks`. The status bar item and Ctrl+Shift+K run the first one. | Runs TRAM code (declarative commands have no handler). Acts for an agent. The worker can change the status bar item's text and tooltip, not its command. | [orca-plugin.json](orca-plugin.json) `contributes.commands`, `contributes.keybindings` |
| `storage:own` | Worker: imported themes (at most 16). Panel: filter and selection sets, custom themes, view choices. | Touches another plugin's storage. | [theme-import.ts](src/worker/theme-import.ts), [filter.js](panel/tram/filter.js) |
| `settings:own` | Reads TRAM Kit's settings. The setup form changes only the seven vault keys. The worker checks the `tm` paths, vault folders and SSH host each time it reads them. | Reads Orca's or other plugins' settings. | [index.ts](src/worker/index.ts), [config.ts](src/worker/config.ts), [guard.ts](src/worker/guard.ts) |
| `workspace:read` | `workspace.readContext`, `workspace.list`, `project.list`: the focused project (for linked selection sets), whether a workspace runs on another host (for *Follow workspace*), and workspace names. | Reads terminals (Orca's wording covers them; TRAM calls only these three methods). Opens, renames or hides a workspace. Sends workspace ids or paths to the panel. | [orca-context.ts](src/worker/orca-context.ts), [orca-links.ts](src/worker/orca-links.ts) |
| `agent:read` | `agents.list` and `agent.status.changed`: which agents work or wait, for the pulse, the vault split warning and the status bar. | Sends input to an agent, stops it, or reads its terminal. | [orca-context.ts](src/worker/orca-context.ts), [split.ts](src/worker/split.ts) |
| Status bar item `agents` | Shows agent counts and a tooltip with each agent's task codename, kind and workspace name. | Shows paths. | [status-bar.ts](src/worker/status-bar.ts) |
| Panel `tram` | Draws the tree, note and graph from what the worker sends. Calls the host only for its own storage and `editor.readTypography`. Escapes all HTML in Markdown. | Reaches the network (Orca's panel policy blocks it), uses `eval` (the build refuses it), or opens links. | [markdown.js](panel/tram/markdown.js), [build.mjs](build/build.mjs) |

### Risks and how the code handles them

| Risk | Mitigation | Code |
| --- | --- | --- |
| **Supply chain** in the bundled graph libraries | Exact versions, lockfile, bundled once into the committed `panel/vendor/`. Nothing is fetched at install or run time. CI rebuilds the bundle and fails if it differs or contains `eval`. Install scripts never run. Daily OSV check; Actions pinned by commit SHA. The worker has no npm dependencies. | [build/package.json](build/package.json), [ci.yml](.github/workflows/ci.yml), [deps.yml](.github/workflows/deps.yml), [docs/dependencies.md](docs/dependencies.md) |
| **Malicious theme zip** (zip bomb, path traversal, script in SVG) | A strict zip reader: ≤ 1 MiB zipped, ≤ 2 MiB unpacked, ≤ 200 entries, no symlinks, encryption, nested archives, `..` paths or ZIP64; size and CRC checked. Only `theme.json` and `.svg` files are read. SVGs are rebuilt from an allowlist (no scripts, `foreignObject`, `use`, `image`, styles or external references) and drawn only as images. | [zip.ts](src/worker/zip.ts), [theme-import.ts](src/worker/theme-import.ts), [svg-sanitize.js](panel/tram/svg-sanitize.js) |
| **Shell injection over SSH** | `ssh` runs via `execFile` with `BatchMode=yes` and `StrictHostKeyChecking=yes`. The host must be a plain name after `--`, so it cannot become an option. The remote command is always `sh -s`; the script goes on stdin with every path and id single-quoted. Notes are read only when their real path is inside the vault. | [ssh.ts](src/worker/ssh.ts), [ssh.test.ts](src/worker/ssh.test.ts) |
| **Vault data leaving the machine** | No `fetch`, sockets or HTTP in the worker or panel; Orca's panel policy blocks the panel's network too. The only outbound connection is `ssh` to your host. | [ssh.ts](src/worker/ssh.ts), [exporter.ts](src/worker/exporter.ts) |
| **The panel asking the worker for more** | Only the `tram.*` requests in [protocol.ts](src/protocol.ts). Notes are requested by node key, not path; symlinks out of the vault are refused. | [index.ts](src/worker/index.ts), [notes.ts](src/worker/notes.ts) |
| **A compromised panel repointing the worker** | Orca lets the panel write TRAM Kit's settings, so the worker checks them on every read: `tm` must be an existing absolute path named `tm` or `taskmem` that not everyone may write; the SSH host must already be in `known_hosts`. Every first use and every change is logged and shown in the status line. | [guard.ts](src/worker/guard.ts), [source-log.ts](src/worker/source-log.ts), [harden.test.ts](src/worker/harden.test.ts) |
| **Writing to the vault** | No write, rename or delete call in `src/` or `panel/`. `tm export graph` and `tm task brief` are read-only (TaskMem may refresh its own cache `.tm/taskindex.json`). | [exporter.ts](src/worker/exporter.ts), [notes.ts](src/worker/notes.ts) |
| **Updates** | Orca asks again whenever an update grows access (capabilities, execution, commands, shortcuts, panels). Releases are tags made by a script that runs validate, tests and `tsc` first. | [release.mjs](tools/release.mjs) |
| **Orca API changes** | `engines.orca` is a tested floor. The worker checks for each host method at start and turns features off instead of failing. A daily workflow diffs each new Orca release's plugin typings. | [compat.ts](src/worker/compat.ts), [docs/orca-compat.md](docs/orca-compat.md) |

### Known limitations

- **An update with the same access installs without a new prompt.** Release tags are not signed.
  To review each version yourself, install from a tag ref (pinned, never moves).
- **A compromised panel can still choose among what already exists:** another executable named
  `tm`, another local vault, or another host in your `known_hosts`. The change is logged and shown,
  not blocked; Orca gives the panel no way to ask you that it could not fake.
- **The SSH host needs a POSIX `sh` and `realpath`.**
- **Symlink checks happen when the file is opened**, so a symlink swapped in between check and read
  could be followed once. That needs write access to your vault.

Report security issues privately: [SECURITY.md](SECURITY.md).

## Privacy

- The plugin reads your vault only through `tm` (read-only) and note file reads, on this computer
  or over SSH to the host you set.
- It makes no network requests and sends nothing anywhere.
- Settings, saved sets and themes stay in Orca's plugin storage.
- The panel gets workspace names only, never workspace ids or paths.
- Your graph shows your task and memory titles: mind that in screenshots.

## Updates

`orca plugin update` moves an install to the newest `vX.Y.Z` tag. An install from a branch or
commit is pinned and never moves. An update that grows access stops with `approval_required` and the
old version keeps running until you approve it.

For hourly automatic updates (all plugins), see `tools/updates/linux/install.sh` (systemd user
timer) and `tools/updates/windows/register-update-task.ps1` (Task Scheduler). Both notify you when
an update needs approval or Orca stops a plugin.

## Troubleshooting

- **Panel shows the setup form:** `tm` or the vault was not found. Set the TaskMem command and vault
  folder, or check them in Settings → Plugins → TRAM Kit.
- **SSH host:** follow [docs/ssh-vault.md](docs/ssh-vault.md).
- **Something else:** `orca plugin logs local.tram-kit` (on Linux `orca-ide`) shows what failed. The
  Health tab lists setup steps that are left.
- **After an Orca update:** the panel footer names missing Orca features; see
  [docs/orca-compat.md](docs/orca-compat.md).

## Licence

[MIT](LICENSE). Third-party licences: `panel/vendor/THIRD_PARTY_NOTICES.txt`.
Contributing: [CONTRIBUTING.md](CONTRIBUTING.md).
