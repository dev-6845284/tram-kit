# TRAM Kit

[![CI](https://github.com/dev-6845284/tram-kit/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/dev-6845284/tram-kit/actions/workflows/ci.yml)
[![Dependencies](https://github.com/dev-6845284/tram-kit/actions/workflows/deps.yml/badge.svg?branch=main)](https://github.com/dev-6845284/tram-kit/actions/workflows/deps.yml)
[![Latest release](https://img.shields.io/github/v/release/dev-6845284/tram-kit)](https://github.com/dev-6845284/tram-kit/releases/latest)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-green)](LICENSE)

**T**asks, **R**ecall **A**nd **M**emory: see what your AI agents are working on and what they
remember, as a live graph in [Orca](https://www.onorca.dev).
Before you install, see [Trust and access](#trust-and-access): what each access Orca lists is for,
and how TRAM Kit limits it.

![The TRAM panel in Orca's dark theme. Two agents pulse on the tasks they work on; a vault change moves one agent to another task and a new task fades in; clicking the agent opens its note; typing "banner" in search finds the new task and focuses it; Esc and Fit return to the whole graph.](https://github.com/dev-6845284/tram-kit/raw/readme-media/docs/media/hero.gif)

<sub>Recorded in the panel's browser harness with a synthetic demo vault (a fictional "Weather app"
project); the pointer and the caption pill are drawn only for the recording.</sub>

## What it is

TRAM Kit is a work-management toolkit for AI agents, built on the TaskMem data structure
(projects, waves and tasks plus layered memory, stored as Markdown notes in one vault folder).

The toolkit has three parts:

| Part | What it does | Where it lives |
| --- | --- | --- |
| **Orca plugin** | A graph of tasks and memory, plus a hierarchy view of the memory files, in an Orca panel | this repository (root) |
| **MCP server** (self-hosted) | Tools for tasks, sessions and memory (`task_*`, `session_*`, `memory_*`). A local program your AI client starts on your computer, not a hosted service: no account, cloud or API key | the TaskMem core repository |
| **AI skills** | Agent instructions (`taskmem` skill) for using the server well | the TaskMem core repository, `skill/` |

The plugin must stay at the root of this repository: the Orca plugin directory lists a community
plugin only when `orca-plugin.json` is at the root of a public repo whose owner is the publisher.
Orca installs the whole folder, so the MCP server and skills are kept out of it.

## What you see

| | |
| --- | --- |
| ![TRAM panel in a light theme: the tree of the realm, project and waves at the top, and below it the graph of tasks (green squares when done), memory facts (blue dots around grey branch nodes) and agents (triangles with a soft ring) linked to their tasks.](https://github.com/dev-6845284/tram-kit/raw/readme-media/docs/media/light.png) | ![TRAM panel in the dark theme with the task "A11Y PASS - labels and contrast check" selected: the note pane shows its type, state, links and body, and the graph dims everything except the task, its wave, its subtask and the task that depends on it.](https://github.com/dev-6845284/tram-kit/raw/readme-media/docs/media/dark-note.png) |
| **Light theme.** Tree, note and graph in one panel; the colours follow Orca's light and dark modes. | **Dark theme, a note selected.** Its note opens with links to its neighbours, and the graph lights up only them. |
| ![The graph in the "Colour-blind safe" theme with the legend open in its bottom-left corner, listing node types by shape and icon, state colours, line kinds and the pulse mark of working agents.](https://github.com/dev-6845284/tram-kit/raw/readme-media/docs/media/colour-blind.png) | ![The TRAM panel with Text size set to 150 percent: the header wraps onto two rows, the tree and the note title are larger, and the graph labels are drawn larger too.](https://github.com/dev-6845284/tram-kit/raw/readme-media/docs/media/text-size-150.png) |
| **Colour-blind safe theme** (protanopia, deuteranopia and tritanopia; a second one is tuned for tritanopia) with the legend, which lists only what the graph shows now. | **Text size 150 %.** Every text in the panel and the graph's labels scale; the header wraps when it must. |

![Two copies of the same light-theme graph side by side, labelled "High contrast graph: Off" and "High contrast graph: On"; on the right the links are darker and thicker and the node colours stronger.](https://github.com/dev-6845284/tram-kit/raw/readme-media/docs/media/high-contrast.png)

**High contrast graph** (here off and on, light theme) lifts labels to 4.5:1 and links and nodes to
3:1 against the background and draws links thicker, with any colour theme.

### The panel, part by part

One **TRAM** panel (html; sigma.js for the graph); TaskMem on this computer, another machine over SSH, or whichever the focused workspace uses.

| Part | What it does |
| --- | --- |
| **Tree** (top left) | The TaskMem hierarchy: realm → memory core → trunk → branch → fact, and realm → project → waves (flat, chain order) → task → subtask, with agents under the task they work on. Each row has a checkbox: ticking or unticking a row does the same to everything below it. Named **selection sets** are saved, and a set can be **linked to an Orca project**: when you switch to a workspace of that project, its set is applied. To link, save the ticks under a name (or choose a saved set), focus a workspace of the project in Orca, then press the link button; when it is off, its tooltip says what is missing. The pin button **Realm global always selected** (on by default) keeps the Realm global row and its live agents ticked: *Untick everything*, unticking a parent and applying a saved set (also one an Orca project applies) leave them ticked, their boxes are disabled with a pin, and saved sets still store only your own ticks. Turn it off to untick Realm global like any row; it is disabled when the vault has no Realm global. Arrow keys, Space (tick), Enter (select). |
| **Health** (tab beside Tree and To-do) | A launch-control checklist. The top line gives the verdict: *GO — all 14 checks pass* or *HOLD — 2 need attention, 1 to review*. Below it three groups, each with its own status light and a go count (*4/5*): **Agents** (one row per AI client TaskMem found on the computer the vault is read on: Claude Code, Codex, Antigravity), **Vault & source** (TaskMem's version, the graph format, which vault is shown, the vault split, export warnings) and **Memory** (facts checked, dead links, missing files, superseded references, duplicates, links to closed work, paths on another machine). Each check is one row: a light that is both a colour and a shape with a glyph (✓ circle go, i ring to review, ? dashed ring not checked, ! diamond needs attention, ✕ square no-go), a short name and a short value (*ready*, *9 missing*). Groups with a problem start open; rows start closed and open to *What this means* and *How to fix*, with a copy button for each command (`tm hooks install --client codex`, `tm-route mode local`, `tm memory health`, `tm validate`), and the details, such as the facts with a missing file (a click opens the fact's note). Search narrows checks and facts. The tab reads *Health N* for facts with warnings plus agent setup steps left. Read-only: TRAM copies text, you run it. Agent rows need TaskMem with `tram.graph/1.4`, memory rows `tram.graph/1.2`; with an older TaskMem those rows say *not checked* and why. |
| **Note** (top right) | The selected note: type and state chips, links to its neighbours, the Markdown body (wikilinks clickable). A task note has a **Copy brief** button (below). |
| **Graph** (bottom) | Every note as a node: shape and icon by type, colour by state (work and agents) or by kind (memory). Selecting in the tree focuses the node here, and the other way round. A subtask draws one line, to its parent task; its own link to the wave shows only while its parent task is hidden (filter or ticks), so it is never left floating. Agents are nodes: an agent's link to the task it works on is strong (it sits next to the task), its links to its realm and main agent are loose. An agent working right now (Orca says so, or without Orca's status a heartbeat in the last five minutes; a sub-agent under such a session) pulses with a soft ring, a still one when motion is off (the **Motion** setting). When an agent attaches to another task or detaches, it glides to its new place; notes and links that appear or go fade in and out. |
| **Filter** (funnel) | A matrix of checkboxes, node types × states (new, defined, in progress, waiting/blocked, done, canceled, archived). A column icon, a state or the corner switches a whole column, row or everything. Named **filter sets** are saved. |
| **Theme** (palette) | "Follow Orca" (colours made for Orca's light and dark modes), two built-in colour-blind safe themes ("Colour-blind safe" for protanopia, deuteranopia and tritanopia; "Colour-blind safe: blue-yellow (tritan)" tuned for tritanopia; checked with `node tools/cvd.mjs`), or custom themes: create, edit (every colour, separately for light and dark, live preview, contrast shown), remove. **Imported** theme packages (below) are added with **Add theme…** (the system file picker, one `.zip` at a time, up to 16), listed with name and version, pickable and removable, with the last import's outcome and any entry the checks dropped. |

The filter and the tree ticks each have a three-state toggle for where they apply: tree and graph,
graph only, or tree only (filter default: both; ticks default: graph). **Fit** (`f`) fits the graph
to the notes shown, not the whole graph; it also happens on opening, after Refresh, and when the
filter or ticks change what is shown (the layout then arranges only the shown notes, so hidden
archived waves do not push the rest apart; it settles off screen first, eases in and stops once
still). On a graph of more than 40 shown notes only the labels that fit are drawn, most important
first (realm, memory core, project, wave, …), cut to a short width; zooming in shows more, and the
hovered or selected note shows its whole title. The header's three buttons show the tree and the note
side by side, the tree only, or the note only. The graph's own buttons (legend, layout, fit,
refresh) sit in the row above it. The graph legend opens in the graph's bottom-left corner and lists
only what the graph shows now: node types (shape and icon), colours (states, and what they mean on
an agent), line kinds and the pulse of agents working now, drawn from the same style code and
theme as the graph; hovering an entry lights its nodes or lines, Esc closes it, and it stays open
or closed across sessions. Other keys: `/` search, `?` legend and keys, Esc clear.

How states map: a task `todo` without a scope is *new*, with a scope (size) *defined*, waiting on an
unfinished dependency *waiting/blocked*; an open task an agent works on is *in progress*. Waves and
projects take their state from their tasks. Memory: active *defined*, superseded *canceled*.
Agents: working on a task *in progress*, idle *new*, Orca says it waits for you *waiting/blocked*,
ended *done*. Anything archived is *archived* (hidden by default).

## Install

Needs [Orca](https://www.onorca.dev) ≥ 1.4.291 and [TaskMem](https://github.com/dev-6845284/taskmem)
(the `tm` command and a vault) on the same computer or on an SSH host.

```sh
orca plugin install dev-6845284/tram-kit     # on Linux: orca-ide plugin install …
```

Orca prints what the plugin asks for (a worker process, its own storage and settings,
`workspace:read`, `agent:read`), its two palette commands, one shortcut and status bar item, and the
`--approve <fingerprint>` command to run once you agree. What each line is for:
[Trust and access](#trust-and-access).
Then open the **TRAM** panel from the right sidebar; if `tm` or the vault is not found, the panel
shows a setup form (the same fields as Settings → Plugins → TRAM Kit).

**No TaskMem yet?** The setup form (and an empty vault) shows a short *What is TaskMem?* card with
the link to TaskMem's install steps and **Try the demo**: a small synthetic graph (a sample project,
waves, tasks, memory facts and two agents, one working and one waiting) that the worker builds in
memory. It runs no program, reads no file and uses no host, so it never mixes with a vault. While it
is on, the header shows a **Demo data** badge, the status line starts with *Demo data*, and every
note says it is synthetic. **Leave demo** goes back to the setup form; the choice is kept in the
plugin's own storage until you leave.

## Settings

Settings → Plugins → TRAM Kit, or the panel's setup form. The export always includes archived
notes; the filter hides them.

| Setting | Default |
| --- | --- |
| Vault | *Follow workspace*: the SSH host's vault for workspaces Orca runs on another machine; for workspaces on this computer (or while Orca has not said where the workspace runs), the vault tm-route's `mode` names in `~/.taskmem/route.json` (`local` or `remote`; this computer's when unset). Falls back to whichever is set up. Also the header's three vault buttons. |
| TaskMem command (this computer) | `tm` on PATH, in `~/.local/bin` or tm-route's venv `~/.taskmem/venv` (`Scripts\tm.exe` on Windows) |
| Vault folder (this computer) | tm-route's local vault, else `~/TaskMem Vault`, `~/Documents/Obsidian Vault` … that holds `TaskMem/` |
| SSH host, TaskMem command and vault folder there (experimental, see [docs/ssh-vault.md](docs/ssh-vault.md)) | tm-route's remote settings (`~/.taskmem/route.json`), else none |
| Realms | every realm |
| Motion | *Follow system*: still when the system asks for reduced motion (Windows: Settings → Accessibility → Visual effects → Animation effects off). *Always* animates anyway, *Never* keeps everything still. Applies at once, without a refresh. |
| Text size | *Follow Orca*: the panel's own 12 px text, scaled only by Orca's UI zoom (Settings → Appearance). *Follow editor font*: as big as Orca's file editor font, editor zoom included (Orca with host API 1.6 or later; older ones keep the default size). *90 %* to *150 %* scale every text in the panel and the graph's labels. At a large size the header wraps and, in a narrow panel, the note goes under the tree. Applies at once. |
| High contrast graph | *Off*. *On* lifts the graph's labels to 4.5:1 and its links, node colours, archived and cancelled notes to 3:1 against the graph background (dimmed notes to 2:1, still weaker than the rest) and draws links thicker, with any colour theme, the colour-blind ones included. *Follow system*: on when the system asks for more contrast or uses forced colours (Windows contrast themes). Applies at once. |
| Status bar | *While agents are active*: TRAM's status bar item (below) shows only while an agent works or waits. *Always* also shows it when idle (`TRAM idle`). *Off* hides it. Applies at once. |

**Status bar item.** On the right of Orca's status bar TRAM counts the agents Orca runs, across
all workspaces it has heard from: `3 working · 1 waiting` (a count of 0 is left out; `blocked`
counts as waiting). It turns amber (warning tone) while any agent waits for you. The tooltip lists
the agents, waiting ones first: `Waiting: STATUS BAR · claude · tram-kit` (the codename of the
TaskMem task the agent's session is attached to, from the latest export, else "no TaskMem task";
the agent kind; the workspace name). Pressing it shows or hides Orca's right sidebar, where TRAM is
one of the tabs: Orca has no call that opens one plugin's panel, so if another tab was last picked
there, pick TRAM once. The same action is the palette command **TRAM: Show or hide the right
sidebar**, also on the shortcut **Ctrl+Shift+K** (Cmd+Shift+K on macOS; change it in Orca's
Settings → Shortcuts). The worker updates the item
only when what it shows changes, at most once a second. Desktop app only. Agents Orca has not
heard from for 12 hours drop out. Because TRAM has a status bar item, Orca keeps its worker
running while the plugin is enabled (also with the setting *Off*); if the panel has not been opened
yet, the worker runs one export when an agent shows up, so the tooltip can name tasks. The item and
its command use no access of their own (see the access list below).

**Vault split warning.** When TaskMem agents write to another vault than the one the panel shows,
a warning line appears above the status line (a polite live region) and the selected vault button
is marked, with the reason in its tooltip. Two rules (`src/worker/split.ts`): tm-route's `mode`
sends new agents on this computer to the other vault (not checked while the focused workspace runs
on another machine, whose agents write there), or a Claude Code, Codex or Antigravity CLI agent in the
focused workspace has been active for 60 s without a live session node in the shown vault (for
example a `TASKMEM_ROUTE` override for one session). Orca names an agent's kind only in
`agents.list`, so the worker remembers it per session. Gemini CLI agents are not counted: TaskMem
hooks only Claude Code, Codex (`tm hooks install --client codex`) and the Antigravity CLI, so they
never have a session node. Codex agents count only once the shown vault has a Codex session node, since
many people run Codex without TaskMem's hooks. Orca
tells the Antigravity CLI (`agy`) apart from the Gemini CLI, also when it runs a Gemini model.
`route.json` is read again with each export. With a `tram.graph/1.1` export (TaskMem `6ccf6af` or
later) session nodes name the machine their agent runs on: the agent rule then says where the
agents run and whether any live session in the shown vault comes from this computer (host names
compared on the first DNS label, case-insensitively); live sessions from other machines are
normal and never warn. Without host data the rules read as before. The vault the panel does not
show is not read. The note view shows an agent's machine as a chip.

The agent rule matches Orca's `sessionId` (in `agents.list` and `agent.status.changed`: the
client's own session id, for Claude Code its hooks' `session_id`, the id TaskMem's session node
records; not the Orca session id `orca agent list` prints) with the shown vault's live session
nodes. Until Orca has a session id for an agent the worker keeps it by terminal (or pane) and
moves it to its session id later; such an agent counts against the live sessions from this
computer that no matched agent holds (only with host data, for a workspace on this computer).
Status events carry no agent kind, so the worker asks `agents.list` again (at most every 10 s,
three times in a row) while an active agent in the focused workspace has none. When what the rule
sees changes, the worker writes one line to `orca plugin logs` (counts and yes/no only, at most
every 5 s): `split W1: agents N (with session id S, hooked H, in focused workspace F), candidates C,
oldest age Xs, matched M -> warn yes|no`.

**Vault switches.** A vault button shows "Switched to SSH host · Undo" (or this computer, follow
workspace) for 5 minutes in a polite status line above the footer, kept while the pointer or focus
is on it; Undo sets the previous value the same way. The worker logs each change of the Vault
setting as `vault switch <old> -> <new> (panel pointer|keyboard|undo, trusted|untrusted)`, or
`(not from the panel)` for Settings or another window, and the panel redraws its vault buttons
from the setting whenever it changes.
**Theme packages.** A package can change node drawings per type and state (graph, tree, legend,
filter, note chip), state colours, edge looks (colour, width, dashes), the working mark (ring or
sparkle), an optional snowfall, the label colour and a node-size factor; not Orca's background or
fonts. The worker reads the zip with a strict reader (no symlinks, encryption, nested archives or
paths outside the zip; ≤ 1 MiB zipped, ≤ 2 MiB unpacked, ≤ 200 entries) and keeps it in plugin
storage; the panel checks it again and sanitises every SVG (a drawing subset only; scripts,
links, styles and external references refused) and shows art only as images. A broken entry falls
back to the built-in look; a refused package keeps the current theme. Both write one line to
`orca plugin logs`. To write one: [docs/themes.md](docs/themes.md) (check a theme with
`node tools/check-theme.mjs <folder|zip>`); design: [docs/themes-proposal.md](docs/themes-proposal.md).

**Download a theme.** Ready-made packages are attached to every release:
[Download christmas.zip](https://github.com/dev-6845284/tram-kit/releases/latest/download/christmas.zip)
(gift boxes, baubles, Santa and elves, snowfall) and
[Download big-icons.zip](https://github.com/dev-6845284/tram-kit/releases/latest/download/big-icons.zip)
(low vision, below). To use one, open the theme drawer, choose **Add theme…** and pick the
downloaded `.zip`. The zips are not in the repository (Orca ships every file of the plugin
folder): `.github/workflows/theme-assets.yml` builds each `themes/<id>/` from the release's tag,
checks it with `tools/check-theme.mjs` and uploads it when a release is published.

**Big icons theme (low vision).** [`themes/big-icons/`](themes/big-icons) is a package for poor
eyesight: every node is drawn 1.8 times larger as a plain bold silhouette (circle for memory, page
for summaries, diamond for projects and waves, rounded square for tasks, triangle for agents) with a
thick outline and no marks inside, and lines are thicker. The state is the node's colour (Follow
Orca's; High contrast graph makes it stronger); the legend, note view, To-do list and tree
tooltips also name it in words. It differs from **Text size**, which scales text (labels, tree, note) and the tree's
icons but not the graph's nodes; Big icons enlarges and simplifies the graph's nodes and leaves text
alone, so the two can be combined. [Download big-icons.zip](https://github.com/dev-6845284/tram-kit/releases/latest/download/big-icons.zip)
(or build it with `node tools/build-theme-zip.mjs themes/big-icons --out big-icons.zip`) and add
the zip with **Add theme…**.

**Another machine.** Orca shows only the plugins installed on the computer it runs on, so a second
desktop (say Windows) needs its own TRAM Kit. TaskMem's `scripts/windows/setup.ps1` (see
TaskMem's `docs/windows.md`) installs TaskMem there with its own, separate vault and writes
`~/.taskmem/route.json`, which this plugin reads for any setting left empty. Over SSH the worker
runs `tm export graph` (and `tm task brief` when you press Copy brief), reads notes with `head -c`, and checks for changes every 15 s with one
`find`, all through `ssh -o BatchMode=yes` as one POSIX `sh -s` script sent on stdin (read-only,
every argument quoted, note paths kept inside the vault's real path; any login shell works, the host
needs `sh` and `realpath`). The key must log in without a prompt (ssh-agent) and the host must
already be in `known_hosts` (`StrictHostKeyChecking=yes`; connect once with `ssh <host>` first). On Windows the built-in `C:\Windows\System32\OpenSSH\ssh.exe` is used; Orca starts
plugin workers without `ProgramData` (and a few other Windows variables), which ssh.exe needs, so
the worker adds the missing ones for ssh. If a poll fails, the plugin log says once how ssh was
started (variable names only, never values) and shows the last lines of an `ssh -v` run.

**Experimental.** Reading a vault over SSH may need extra troubleshooting: a key that logs in
without a prompt (`ssh -o BatchMode=yes <host> true`), the host already in `known_hosts`
(`StrictHostKeyChecking=yes`), the absolute path of `tm` on the host (a non-interactive login often
has a shorter `PATH`), a POSIX `sh` there, and for a Windows host the WSL route (TaskMem's
[docs/wsl-vault.md](https://github.com/dev-6845284/taskmem/blob/main/docs/wsl-vault.md)). The
panel's message and `orca plugin logs local.tram-kit` say what failed. Step by step:
[docs/ssh-vault.md](docs/ssh-vault.md).

Orca access it asks for: its own storage and settings, `workspace:read` (which Orca project is in
focus, for linked selection sets, and which workspace each agent runs in) and `agent:read` (agent
status, for waiting/blocked agents). Nothing that changes Orca: TRAM Kit does not open, rename or
focus anything there (0.7.0 asked for `workspace:write`; it is gone again).

- **Workspace name** (on a to-do row, and in the note view of a task or an agent): `Workspace:
  tram-kit`, the Orca workspace that task's agent runs in; pressing it copies the name. It appears
  only when Orca has placed one of the task's agent sessions (or one of its subtasks') in a
  workspace: TaskMem's `session_id` matched with the `sessionId` of Orca's agents (agent status
  events, the focused workspace's agents, and once at start each busy workspace's agents on Orca
  with host API 1.10). Agents Orca has not seen in the last 12 hours, or that ran outside Orca,
  show none. The panel gets the name only, never the workspace's id or path.
- **Copy brief** (clipboard icon, in a task's note header and on every to-do row): copies a hand-off
  brief for a fresh agent: TaskMem's own `tm task brief <id>` text (the same as the `task_brief`
  MCP tool): task title and id, deliverable, acceptance, open subtasks, sibling tasks, dependencies,
  related memory facts, and how to start: `session_attach(node=<your node id>, task_id=…)` (TASK LOCK
  refuses it while another agent holds the task), a `memory_recall` hint with the realm, and
  `task_done` at the end. The worker runs it read-only when you press the button, on this computer or
  over SSH like the export. The status line (to-do list: its screen-reader message) says *Brief
  copied*, or why not (TaskMem's error, or *the clipboard refused it*). In demo mode it copies a
  synthetic brief in the same layout, marked as demo data. Tab or Right arrow reaches the button on a
  to-do row.
- **Orca Tasks:** open Orca's palette (*Search everything*, Ctrl+K; Cmd+K on macOS, Orca's
  default) and run **TRAM: Open Orca Tasks**, a declarative command for Orca's built-in
  `view.tasks` action (no worker, no access). Orca's own Tasks button in its title bar does the
  same. A panel cannot run Orca commands, so the TRAM panel has no button for it; bind a shortcut
  to the command in Orca's keyboard settings if you use it often.

## Privacy

The plugin reads your TaskMem vault only through `tm export graph`, `tm task brief` (Copy brief) and read-only note reads, on
this computer or over `ssh -o BatchMode=yes` to the host you set. It makes no network requests of its
own and sends nothing anywhere; settings and saved filter or selection sets stay in Orca's plugin
storage. Orca workspace ids and paths stay in the worker; the panel only learns workspace names. Your graph shows your task and memory titles: mind that when you share screenshots.

## Trust and access

When you install or update TRAM Kit, Orca lists what it asks for and waits for your approval. This
section explains each line: which part of TRAM Kit needs it, what TRAM Kit does with it, and what it
never does. It also lists the risks we know of and how the code handles them. Every claim links to
the code that backs it.

**Components and the access each one uses.** Each arrow is labelled with the access it uses.

```mermaid
flowchart TB
  subgraph ORCA["Orca"]
    approval["Install approval"]
    events["Orca events"]
    hostapi["Host API"]
    store[("Plugin storage<br/>and settings")]
    ui["Status bar, command palette,<br/>right sidebar, Tasks view"]
  end
  subgraph TRAM["TRAM Kit"]
    panel["TRAM panel<br/>isolated frame, no Node"]
    worker["TRAM worker<br/>Node process"]
    item["Status bar item"]
    cmds["2 palette commands<br/>declarative, no code"]
  end
  approval -- "execution: trusted-worker" --> worker
  events -- "workspace.changed<br/>agent.status.changed" --> worker
  worker -- "workspace:read<br/>agent:read" --> hostapi
  worker -- "storage:own<br/>settings:own" --> store
  panel -- "storage:own" --> store
  panel -- "tram.* requests only" --> worker
  worker -- "statusBar.update" --> item
  item -- "shown in the status bar;<br/>press runs a command" --> ui
  cmds -- "in the palette; Orca runs<br/>sidebar.right.toggle, view.tasks" --> ui
```

**Where your data goes.** Everything stays on this computer, or on the SSH host you set.

```mermaid
flowchart LR
  vault[("TaskMem vault<br/>this computer")]
  tm["tm export graph<br/>read-only"]
  rvault[("TaskMem vault<br/>SSH host")]
  zip["Theme .zip<br/>you pick it"]
  worker["TRAM worker"]
  panel["TRAM panel"]
  store[("Plugin storage")]
  vault -- "read by" --> tm
  tm -- "JSON on stdout<br/>execFile, no shell" --> worker
  vault -- "one note: read file<br/>changes: fs.watch" --> worker
  rvault -- "ssh BatchMode, sh -s:<br/>tm export, head -c, find" --> worker
  worker -- "graph pages, note text,<br/>workspace names only" --> panel
  zip -- "file picker,<br/>base64 parts" --> panel
  panel -- "tram.themeAdd" --> worker
  worker -- "strict zip reader:<br/>theme.json + SVG text" --> store
  store -- "SVG sanitised,<br/>drawn as an image" --> panel
```

<details>
<summary>Text version of the two diagrams</summary>

- Orca starts the **TRAM worker** as a normal Node process (`execution: trusted-worker`). The
  **TRAM panel** runs in Orca's isolated frame without Node and can only send the worker the
  `tram.*` requests listed in [src/protocol.ts](src/protocol.ts), and keep its own preferences in
  plugin storage.
- The worker asks Orca's host API for workspaces, projects and agents (`workspace:read`,
  `agent:read`), hears `workspace.changed` and `agent.status.changed`, and updates the **status bar
  item** (`statusBar.update`). It keeps imported themes and settings in plugin storage
  (`storage:own`, `settings:own`).
- Pressing the status bar item runs the palette command *TRAM: Show or hide the right sidebar*. It
  and *TRAM: Open Orca Tasks* are declarative: Orca runs its own `sidebar.right.toggle` and
  `view.tasks` actions, and no TRAM code runs.
- Data: the worker runs `tm export graph` (read-only; `tm task brief <id>` when you press Copy brief) on this computer, or over
  `ssh -o BatchMode=yes` (a POSIX `sh -s` reading the commands on stdin) on the host you set, reads one note file when you open it, and watches the
  vault for changes (a `find` poll over SSH). It sends the panel graph pages, note text and
  workspace names, never workspace ids or paths.
- A theme `.zip` you pick goes from the panel to the worker in base64 parts. A strict zip reader
  keeps only `theme.json` and its SVG text and saves them in plugin storage. The panel then
  sanitises every SVG and draws it only as an image.

</details>

### What each approval line is for

| Orca's line | Needed by | What TRAM Kit does with it | What it never does | Code |
| --- | --- | --- | --- | --- |
| **Full access**: "runs as a normal program and can read your files, use your saved logins and SSH keys, use the network, run other programs and control Orca, including your terminals and agents". Orca shows it for `execution: trusted-worker`, a `main` worker, or any `events` contribution, and TRAM Kit has all three. | TRAM worker and its two event subscriptions | Runs `tm export graph` (read-only), `tm task brief <id>` (read-only, when you press Copy brief) and `ssh`, both with `execFile` and no shell. Reads one note file inside the vault when you open it, watches the vault's `TaskMem/` and `Projects/` folders, and reads `~/.taskmem/route.json`. `ssh` uses your agent's key, and only for the SSH host you set (or tm-route's host). Orca has no narrower mode that can start `tm` or `ssh`. | Writes no file, so it never writes to the vault. Makes no network request of its own: the only connection is `ssh` to that host. Reads no other saved logins. Never uses terminals, secrets, `commands.run`, notifications, agent launch, `workspace.open` or `editor.open`. The host methods it calls are the five in the next rows. The panel cannot replace the worker: Orca gives panels no network (`connect-src 'self' data: blob:`) and no files, and events need a worker. | [exporter.ts](src/worker/exporter.ts), [brief.ts](src/worker/brief.ts), [ssh.ts](src/worker/ssh.ts), [notes.ts](src/worker/notes.ts), [watch.ts](src/worker/watch.ts), [config.ts](src/worker/config.ts) |
| **"Its commands can act for you or your agents"**. Orca shows it for any declarative contribution: here the two palette commands, the shortcut **and** the status bar item. | The 2 palette commands, the shortcut Ctrl+Shift+K (Cmd+Shift+K on macOS) and the status bar item | *TRAM: Show or hide the right sidebar* runs Orca's built-in `sidebar.right.toggle`, and *TRAM: Open Orca Tasks* runs `view.tasks`. Pressing the status bar item or the shortcut runs the first one. Both are aliases for actions Orca already has in its own palette. The line would go away only if TRAM dropped both commands, the shortcut and the status bar item. | Runs TRAM code: a declarative command has no handler. Acts for an agent, or runs any other action. The worker's `statusBar.update` can change the item's text, tone and tooltip, but not its command. | [orca-plugin.json](orca-plugin.json) `contributes.commands`, `contributes.keybindings` |
| `storage:own` | Worker and panel | Worker: imported themes (`themes.imported`, at most 16) and the last import's outcome. Panel: filter and selection sets, custom themes, and view choices (legend open, snowfall, To-do or Health view). | Reads or writes another plugin's storage (Orca scopes it to TRAM Kit). | [theme-import.ts](src/worker/theme-import.ts), [panel/tram/filter.js](panel/tram/filter.js) |
| `settings:own` | Worker; the panel's setup form through `tram.config` | Reads TRAM Kit's settings (vault choice, `tm` paths, SSH host, realms, Motion, Text size, High contrast graph, Status bar). The setup form changes only the seven vault keys. Orca gives the panel the same settings directly, so the worker checks the `tm` paths, vault folders and SSH host each time it reads them (see *A compromised panel repointing the worker* below). | Reads Orca's or other plugins' settings. | [index.ts](src/worker/index.ts) `handleSetup`, [config.ts](src/worker/config.ts), [guard.ts](src/worker/guard.ts) |
| `workspace:read` | Worker | `workspace.readContext`, `workspace.list`, `project.list`: the focused workspace's project (for selection sets), whether it runs here or on another host (for *Follow workspace*), and workspace names (for `Workspace: <name>`). | Lists or reads terminals, which Orca's wording for this access also covers (TRAM Kit calls only these three methods). Opens, renames or hides a workspace (that needs `workspace:write`, which TRAM Kit does not ask for). Sends workspace ids or paths to the panel: the panel gets only names, project ids and project names. | [orca-context.ts](src/worker/orca-context.ts), [orca-links.ts](src/worker/orca-links.ts) |
| `agent:read` | Worker | `agents.list` and `agent.status.changed`: which agents are working or waiting, for the graph's pulse, the vault-split warning and the status bar counts. | Sends input to an agent, stops it, or reads its terminal. | [orca-context.ts](src/worker/orca-context.ts), [split.ts](src/worker/split.ts) |
| Status bar item `agents` | Worker (`statusBar.update`) | Shows `N working · M waiting` and a tooltip with each agent's task codename, kind and workspace name. Updates only on change, at most once a second. Pressing it runs *TRAM: Show or hide the right sidebar*. | Shows paths. | [status-bar.ts](src/worker/status-bar.ts) |
| Panel `tram` | Panel | Draws the tree, the note and the graph from what the worker sends. Calls the host directly only for its own storage and `editor.readTypography` (for *Text size: Follow editor font*). Renders Markdown with everything HTML-escaped. Copies a workspace name to the clipboard when you press its button. | Reaches the network (Orca's panel policy blocks it), uses `eval` (the build refuses it), or opens links (external links stay text). | [panel/tram/markdown.js](panel/tram/markdown.js), [build/build.mjs](build/build.mjs) |

### Possible dangers and mitigations

| Danger | How the current code handles it | Code |
| --- | --- | --- |
| **Supply chain:** a bad npm release in the bundled graph libraries | sigma, graphology, ForceAtlas2, `@sigma/node-image` and lucide icons are pinned exactly, locked in `build/package-lock.json`, and bundled once into the committed `panel/vendor/` files. Nothing is fetched at install or run time. CI rebuilds the bundle and fails if it differs from the committed one or contains `eval`/`new Function`. Install scripts never run: `build/.npmrc` sets `ignore-scripts=true` and every workflow passes `--ignore-scripts` (esbuild, the only package with one, gets its platform binary as an optional dependency). Dependabot proposes updates weekly. A daily OSV check fails on an advisory in shipped code and opens an issue. GitHub Actions are pinned by commit SHA. The worker has no npm dependencies, only `node:` built-ins. | [build/package.json](build/package.json), [ci.yml](.github/workflows/ci.yml), [deps.yml](.github/workflows/deps.yml), [dependabot.yml](.github/dependabot.yml), [docs/dependencies.md](docs/dependencies.md) |
| **A malicious theme zip** (zip bomb, path traversal, script in SVG) | The worker's own zip reader refuses archives over 1 MiB, more than 200 entries or 2 MiB unpacked, a ratio over 100:1, encrypted entries, symlinks, nested archives, absolute or `..` paths, ZIP64, multi-disk archives, unknown compression, and duplicate names. It checks each entry's size and CRC after inflating, with an output cap. Only `theme.json` (≤ 256 KiB) and `.svg` files (≤ 8 KiB) are read. The panel's sanitiser rebuilds each SVG from an allowlist of drawing elements and attributes, and refuses scripts, `foreignObject`, `use`, `image`, styles, animation, text and external references. Art is drawn only as an image, where scripts cannot run anyway. Upload parts are checked for size, count and base64, and expire after a minute. | [zip.ts](src/worker/zip.ts), [theme-import.ts](src/worker/theme-import.ts), [theme-upload.ts](src/worker/theme-upload.ts), [panel/tram/svg-sanitize.js](panel/tram/svg-sanitize.js) |
| **Commands run over SSH** (shell injection) | `ssh` is started with `execFile` and no local shell. The host must be a plain host name, IP address or `~/.ssh/config` alias (optionally `user@`): no spaces, quotes, ports or leading `-`, and it comes after `--`, so it cannot become an ssh option such as `-oProxyCommand`. `BatchMode=yes` means ssh never prompts for anything, and `StrictHostKeyChecking=yes` means it connects only to a host whose key is already in your `known_hosts`. The remote command is always `sh -s`, which every login shell (sh, bash, zsh, fish, csh) reads the same way; the POSIX script goes to that `sh` on stdin, so the login shell never parses it. The script is built from four fixed shapes (`tm export graph`, `tm task brief <id>` with a plain task id, `head -c`, `find`), with every path, realm and id single-quoted; tests run quotes, spaces, `$` and backticks through a real `sh -s`. Note paths must end in `.md`, and the remote side reads a note only when its `realpath` is inside the vault's. ssh connects only to the host in Settings (or tm-route's `remote.host`). | [ssh.ts](src/worker/ssh.ts) `shellQuote`, `sshArgs`, `noteCommand`, `remoteNotePath`; [ssh.test.ts](src/worker/ssh.test.ts) |
| **Vault data leaving the machine** | No `fetch`, sockets or HTTP in the worker or the panel, and Orca's panel content policy (`connect-src 'self' data: blob:`) blocks the panel's network anyway. The only outbound connection is `ssh` to your host. Notes and the graph go only to the panel. The plugin log (`orca plugin logs`) stays in Orca on this computer. | [ssh.ts](src/worker/ssh.ts), [exporter.ts](src/worker/exporter.ts) |
| **What the panel can ask the worker** | Only the `tram.*` requests in [src/protocol.ts](src/protocol.ts). `tram.note` takes a node key from the current graph, not a path; the path comes from `tm`'s export, and the file's real path (symlinks resolved) must be inside the vault's real path, so a symlink in the vault that points outside it is refused. The watched `TaskMem/` and `Projects/` folders are checked the same way. `tram.page` checks the snapshot id and the page number. `tram.config` writes only string values of the seven vault keys. `tram.log` is cut to 4,000 characters. Theme uploads are validated as above. | [index.ts](src/worker/index.ts), [notes.ts](src/worker/notes.ts) `realInsideVault`, [watch.ts](src/worker/watch.ts) `watchRoot` |
| **A compromised panel repointing the worker** (another program or SSH host) | Orca lets the panel write TRAM Kit's settings itself, so the worker checks them each time it reads them, whoever wrote them. The `tm` setting must be an absolute path to an existing executable file named `tm` or `taskmem` (`.exe` on Windows) that not everyone may write; it is run with fixed `export graph` arguments and no shell. The panel cannot create files, so it can only pick a `tm` that already exists. The SSH host must be a plain name (above) whose key is already in `known_hosts`, a file the panel cannot write; the remote `tm` must also be named `tm` or `taskmem`, and the remote vault must be an absolute or `~/` path. Each first use of a `tm`, vault and SSH host goes to the plugin log; a change to another one while the worker runs goes to the log and stays in the panel's status line (*SSH host changed at 10:32 (see the plugin log)*). | [guard.ts](src/worker/guard.ts), [config.ts](src/worker/config.ts) `findTm`, [source.ts](src/worker/source.ts), [source-log.ts](src/worker/source-log.ts); [harden.test.ts](src/worker/harden.test.ts) |
| **Workspace ids and paths reaching the panel** | The worker keeps workspace ids (which contain paths) and drops `project.list`'s `path`. The panel gets session id → workspace name, plus project ids and names. | [orca-links.ts](src/worker/orca-links.ts) `workspaceNames`, [orca-context.ts](src/worker/orca-context.ts) `view` |
| **Writing to the vault** | The worker never writes a file: no write, rename or delete call anywhere in `src/` or `panel/`. `tm export graph` is TaskMem's read-only export, and `tm task brief` only renders text: it writes no note (like any `tm` command it may refresh TaskMem's own parse cache `.tm/taskindex.json`). Notes are opened read-only, and the remote side runs only `tm`, `realpath`, `head -c` and `find -printf`. | [exporter.ts](src/worker/exporter.ts), [notes.ts](src/worker/notes.ts), [ssh.ts](src/worker/ssh.ts), [AGENTS.md](AGENTS.md) |
| **Consent and updates** | Orca asks again whenever an update grows access: capabilities, execution level, commands, shortcuts or panels. Until you approve, the old version keeps running. Releases are annotated `vX.Y.Z` tags made by `tools/release.mjs`, which refuses a dirty tree or a version that is not newer, and runs validate, tests, typings and `tsc` first. The scheduled update runners report an update that needs approval (exit 3) and any plugin Orca stopped (`needsReconsent`, `status: error`). | [tools/release.mjs](tools/release.mjs), [tools/updates/](tools/updates/), [Releasing and updates](#releasing-and-updates) |
| **Orca API drift** (an Orca update removes something TRAM uses) | `engines.orca` is a tested floor (`test/engines-floor.test.ts` keeps it at or above every manifest field and host method TRAM uses, and pins the capability list and command actions). At start the worker checks for each host method and logs what is missing; features turn off instead of failing. A daily workflow compares each new Orca release's typings with the pinned copy and opens an issue. | [engines-floor.test.ts](test/engines-floor.test.ts), [compat.ts](src/worker/compat.ts), [orca-watch.yml](.github/workflows/orca-watch.yml), [docs/orca-compat.md](docs/orca-compat.md) |

**Known limitations** (not fixed today; reports welcome, see [SECURITY.md](SECURITY.md)):

- **An update with the same access installs without a new prompt.** Orca asks again only when access
  grows, so new worker code with the same access runs after `orca plugin update`, and the scheduled
  runners apply it within the hour. The release tags are not signed, so trust rests on the
  `dev-6845284` GitHub account and the release checks above. To review each version yourself,
  install from a tag ref (pinned, never moves) and skip the scheduled runner.
- **The panel can still choose among what already exists.** A compromised panel could switch the
  worker to another existing executable named `tm` or `taskmem`, another local folder that holds
  `TaskMem/`, or another host in your `known_hosts` that your SSH agent can log in to (with the same
  read-only commands). The change is logged and shown, not blocked: Orca gives the panel the
  same settings as the worker and no way to ask you that the panel could not fake. The panel could
  hide its own status line, but not the worker's lines in `orca plugin logs`.
- **The SSH host needs a POSIX `sh` and `realpath`** (GNU coreutils, BusyBox, macOS 13 or later).
  The login shell itself can be anything.
- **Symlink checks happen when the file is opened.** A symlink swapped in between the check and the
  read could still be followed once; that needs write access to your vault.

## How it reads TaskMem

The worker (`src/worker`) runs `tm export graph` (TaskMem ≥ the `tram-export` change), a read-only
command that prints the whole graph as JSON. The format is the contract in
[docs/graph-contract.md](docs/graph-contract.md) (`tram.graph/1`). The plugin never parses the
vault's frontmatter itself; it only reads a note's text, read-only, when the note view opens, and
runs `tm task brief <id>` (read-only) when you press Copy brief.

## Develop

```sh
node build/deps.mjs install   # build tooling, outside this folder (see below); once per lockfile
orca plugin validate .
orca plugin test .            # worker, Orca context, stages, filter, tree model, themes, Markdown, layout
node build/deps.mjs tsc -p .  # type check
orca plugin dev watch .       # loads this folder into Orca; Ctrl-C unloads it
```

CI has no Orca, so its `tsc` uses a committed copy of the Orca plugin typings in
`tools/ci/orca-types` (`node tools/ci/orca-types.mjs install` copies it to `.orca/types`). After an
Orca update, `node tools/ci/orca-types.mjs check` (part of the release checks) fails until you run
`node tools/ci/orca-types.mjs update` and commit `tools/ci/orca-types`.

| Path | What |
| --- | --- |
| `src/worker/` | worker: config, export runner and paging, snapshot, note reads, vault watch, Orca project and agent status (`orca-context.ts`), the vault-split warning (`split.ts`), vault switch log (`vault-switch.ts`), theme packages (`zip.ts` reader, `theme-import.ts`, `theme-upload.ts` for the picker's parts) |
| `panel/tram/` | the panel (plain ES modules, no build step): `main.js` wiring, `prefs.js` + `motion-pref.js` + `display-pref.js` + `contrast.js` the Motion, Text size and High contrast graph settings, `data.js` loading, `stages.js` state mapping, `filter.js`, `tree-model.js` + `tree.js`, `note.js`, `themes.js` + `theme-editor.js` + `theme-control.js` palettes and the theme drawer, `theme-format.js` + `svg-sanitize.js` + `art.js` + `theme-packages.js` + `theme-drawer-packages.js` + `theme-upload.js` theme packages, `view.js` sigma (+ `view-options.js` programs and styles, `textures.js`) + `motion.js` transitions, `snow.js` snowfall, `settle.js` the force layout run, `pulse.js` working agents, `layout.js` + `fit.js` + `labels.js` seed, fit and label placement, `agent-space.js` room around agents after a fit, `split.js` panes, `footer.js` status line, vault-split warning and vault buttons, `vault-notice.js` the switch notice with Undo, `style.js` encoding, `ui.js` DOM helpers |
| `src/protocol.ts`, `src/contract.ts` | panel ↔ worker requests; the export contract |
| `test/` | `fake-tm.mjs`, synthetic fixtures (`tools/make-fixture.mjs` writes them; `fixtures/themes/tiny` a 3-drawing test theme), graph and theme module tests |
| `dev/mock-orca.js`, `tools/serve-harness.mjs` | browser harness for the panel without Orca |
| `tools/release.mjs`, `tools/updates/` | release tagging; scheduled `orca plugin update` for Linux and Windows (see Releasing and updates) |

**README images** live on the orphan branch `readme-media`, not in this tree: Orca installs and
hashes every file of the plugin folder, so images here would ship with every install. They come
only from the harness with a synthetic demo vault; rebuild them with that branch's
`capture/make.sh` and look at every frame before committing.

**The panel in a browser.** `node tools/serve-harness.mjs` serves the panel with a stand-in Orca
bridge on 127.0.0.1, using the synthetic fixture; `--data <export.json>` and `--vault <dir>` use
your own export and notes (local only, never committed). Open the printed URL; `?theme=light` for
the light theme, `?project=1` to pretend an Orca project is in focus, `?workspaces=0` for no
workspace names (the fixture's first two sessions have some). In the page,
`__mutate(doc => …)` changes the snapshot like a vault edit (e.g. move an agent's `task` edge) and
`__setContext({ agents: { <session_id>: 'waiting' } })` sends Orca agent status;
`?lease=on|off|unknown` sets the Long-tool lease line in agent and held-task notes (default `unknown`);
`?split=route|live|both|host|host-none` or `__setSplit('route' | 'live' | 'both' | 'host' | 'host-none' | null)`
shows a vault-split warning (`host` and `host-none`: the agent rule's wording with a 1.1 export); a vault button shows the
switch notice, `__switches` lists the switches as the worker would log them and `__setSource(mode)` plays a
change in Settings; `?sourceChange=1` shows the worker's source change note, `?setup=badtm` the setup form for a
refused `tm`, `?setup=none` the setup form with the demo offer and `?setup=empty` an empty vault. **Try the demo** shows the
worker's own demo graph (the server bundles `src/worker/demo.ts` as `/demo.js`); `localStorage['tram:demo.on']` keeps it on. The harness has no
worker, but the theme drawer's **Add theme…** works: the server runs the worker's upload and import
code (`theme-upload.ts`, `theme-import.ts`) on the picked zip and the list is kept in
`localStorage['tram:themes.imported']`.

**Build tooling lives outside the plugin folder.** `orca plugin inspect` and folder installs count
every file in the plugin folder, `node_modules/` included (at most 2,000 files and 50 MiB), and the
build tooling (TypeScript, esbuild, the graph libraries) is about 128 MB. So `build/package.json`
and its lockfile stay here, but `node build/deps.mjs install` runs `npm ci` in
`~/.cache/tram-kit/build-deps/<lockfile hash>` (`%LOCALAPPDATA%` on Windows, `$XDG_CACHE_HOME` if
set; `TRAM_BUILD_DEPS=<dir>` picks another folder). Worktrees with the same lockfile share it.
It also writes `.orca/build-deps.json` (git-ignored), which `tsconfig.json` extends to find
`@types/node`. `node build/deps.mjs path` prints the folder. A `build/node_modules` left from an
older checkout makes `inspect` fail: move it out of the folder.

## Graph libraries (build step)

Orca panels cannot import bare npm packages, so the graph libraries are bundled once into
`panel/vendor/graph-libs.js` (committed, ESM) and the html graph panel imports that file:

| Package | Version | Licence |
| --- | --- | --- |
| sigma | 4.0.6 | MIT |
| graphology | 0.26.0 | MIT |
| graphology-layout-forceatlas2 | 0.10.1 | MIT |
| @sigma/node-image | 4.0.2 | MIT |
| lucide-static (icons copied into `panel/vendor/icons.js`) | 1.89.0 | ISC |

```sh
node build/deps.mjs install && node build/build.mjs   # rebuilds panel/vendor/graph-libs.js and icons.js
```

`build/.npmrc` sets `bin-links=false` (no `node_modules/.bin` symlinks; Orca refuses a plugin
folder that contains symlinks, which mattered while the install lived in `build/`).
`build/build.mjs` also fails if the bundle contains `eval` or `new Function`, which the panel's
content policy blocks. Licences are in `panel/vendor/THIRD_PARTY_NOTICES.txt`.

Every locked package with its shipped/build-only status, latest version, licence and OSV advisories: [docs/dependencies.md](docs/dependencies.md) (`node tools/deps-table.mjs`, checked daily).

## Releasing and updates

Releases are annotated version tags `vX.Y.Z` on `main`. Machines install from tags, and
`orca plugin update` moves a tag install to the newest `vX.Y.Z` tag. An install from a branch or
commit is pinned and never moves, so always install without a ref (Orca then takes the newest tag).

**Release.** Bump `version` in `orca-plugin.json` → commit → push `main` → `node tools/release.mjs`.
The script checks that you are on `main`, the tree is clean (untracked files too), `main` equals
`origin/main`, the version is X.Y.Z, not tagged here or on `origin` and above every existing
`vX.Y.Z` tag (Orca picks the highest), and that `orca plugin validate .`, `orca plugin test .`,
`node tools/ci/orca-types.mjs check` (the pinned typings CI uses match this Orca) and `tsc` pass. Then it creates the annotated tag `v<version>` at HEAD and pushes only that tag.
`--dry-run` runs every check and stops before tagging. Its tests are `test/release.test.mjs`.
Then publish the release page (`gh release create vX.Y.Z --verify-tag --notes-file …`): the
**Theme assets** workflow attaches `christmas.zip` and `big-icons.zip` to it (re-run it by hand
for an older tag: Actions → Theme assets → Run workflow).

**Install on a machine.** `orca plugin install dev-6845284/tram-kit` (on Linux `orca-ide`, never
bare `orca`), then re-run with `--approve <fingerprint>` as it prints. An update that asks for the
same access keeps its approval; one that grows access (capabilities, execution level, commands,
shortcuts, panels) fails with `approval_required` (exit 3) and the running version stays.

**Scheduled updates** run `orca plugin update --all --json` (every installed plugin, not just TRAM):

| OS | Files | Install | Logs |
| --- | --- | --- | --- |
| Linux | `tools/updates/linux/` systemd user service + timer (hourly, `Persistent=true`) | `tools/updates/linux/install.sh` (`--no-enable`, `--uninstall`) | `journalctl --user -u orca-plugin-update` |
| Windows | `tools/updates/windows/` Task Scheduler task (hourly and at logon, only while logged on, hidden) | `register-update-task.ps1` (`-DryRun`, `-RunNow`, `-Unregister`) | `%LOCALAPPDATA%\orca-plugin-update\update.log` |

Exit 3 (approval needed) and failures such as `git_auth_failed` raise a desktop notification
(notify-send / toast) and a log line; run `orca plugin update --all` by hand to see the
`--approve` command. A successful run that updated something shows a quiet notification on Linux.

After every run both runners also read `orca plugin list --json`: an installed plugin that Orca
will not run (`status: error`, for example `requires Orca …` or an invalid manifest after an Orca
update, or `needsReconsent`, stopped until approved again) is logged as `PLUGIN NOT RUNNING` on
each run and notified once, again only when the set of problems changes.

**Orca updates.** Orca updates itself almost daily and its `engines.orca` takes only a floor
(`>=x.y.z`), so TRAM cannot exclude a future Orca. How a breaking Orca change is caught and
handled is in [docs/orca-compat.md](docs/orca-compat.md); in short:

- *Before it arrives:* `.github/workflows/orca-watch.yml` diffs each new Orca release's plugin
  typings with the pinned copy (`node tools/ci/orca-upstream.mjs latest`) and opens an issue
  (`orca-api`, or `orca-breaking` when something TRAM uses changed).
- *On the machine:* the worker logs `compat ok (host API 1.x)` or what is missing
  (`orca plugin logs local.tram-kit`), the panel names missing features in its footer, and the
  update runner reports a plugin Orca refuses to load.
- *Patch flow,* once the local Orca has the new version: `node tools/ci/orca-types.mjs update`,
  `orca plugin validate .` (read the warnings too: a removed method in guarded code is only a
  warning), `orca plugin test .`, `tsc -p .`; fix with feature detection (`host.has`,
  `orca.api.minor`) so one TRAM runs on both Orcas; patch bump and release as above. Raise
  `engines.orca` only when an old path is dropped; `test/engines-floor.test.ts` keeps it at or
  above every field and host method TRAM uses. A fix must not grow capabilities.
- *Last resort:* install a known-good TRAM from its tag ref (pinned, never moves) until the fix
  ships. Holding Orca itself back is not recommended.

**Orca must be running.** The CLI talks to the running app: with Orca closed, `plugin update`
exits 1 with `runtime_unavailable` (and Orca's Linux CLI shim exits 1 with "Orca CLI is
unavailable"). Both runners check `orca status --json` first and log "Orca is not running;
skipped" with exit 0; the next hourly run (or the logon run, 2 minutes after logon) catches up.

**Private vs public.** Git runs on the Orca host with that user's own credentials and never
prompts. While the repository is private, each machine needs Git read access to github.com in
the same user context as the scheduled task: `gh auth setup-git` (after `gh auth login`) or Git
Credential Manager (Git for Windows' default). That is why the Windows task runs only while the
user is logged on. Without it updates fail with `git_auth_failed`. Once the repository is public no
credentials are needed. Once TRAM Kit is listed in a catalog, catalog installs
(`orca plugin install <publisher.id>`) update to the release the catalog offers, not the newest
tag: each release also needs a catalog entry, printed by `orca plugin release-entry .` for HEAD.

**Listing on orca.dev/plugins** (when the user says it is time): make the repository public,
`gh repo edit dev-6845284/tram-kit --add-topic orca-plugin`, release as above, then check
`https://www.onorca.dev/plugins/dev-6845284/tram-kit`. The plugin page's manifest images (`icon`
256×256, `cover` 1600×1000, up to six `screenshots`) are still to add; like the README media they
must come from the synthetic fixture, never from a real vault. See the
[plugin authoring guide](https://github.com/stablyai/orca/blob/main/docs/reference/plugin-authoring.md).

## License

[MIT](LICENSE). TRAM Kit is free to install and use. Third-party licences:
`panel/vendor/THIRD_PARTY_NOTICES.txt`. Contributing: [CONTRIBUTING.md](CONTRIBUTING.md); security
reports: [SECURITY.md](SECURITY.md).
