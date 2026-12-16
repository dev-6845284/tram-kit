# Changelog

Releases are the `vX.Y.Z` tags; machines update from them (README "Releasing and updates").

## 0.8.0 (2026-12-16) - first public release

- **No donation link for now.** `.github/FUNDING.yml` (the GitHub Sponsor button) and the README's sponsor sentence are removed until donations are clarified. The plugin stays free to install and use. No new access, commands, shortcuts or panels.
- **Health tab as a launch-control checklist (LAUNCH CONTROL).** The Health tab no longer reads as a long report. A verdict line on top (*GO — all 14 checks pass* / *HOLD — 7 need attention, 2 to review*), then three groups, each a button with its status light, name and go count (*4/5*): **Agents** (Claude Code, Codex, Antigravity: *ready* or *2 steps*), **Vault & source** (TaskMem version, graph format, vault shown, vault split, export warnings) and **Memory** (facts checked, dead links, missing files, superseded refs, duplicates, closed links, paths on another machine). Every check is one compact row: a light shown by colour and by shape and glyph (✓ circle, i ring, ? dashed ring, ! diamond, ✕ square; outlines in forced colours), a short name and a short value. Groups with a problem start open, all-go groups closed; rows start closed and open to *What this means*, *How to fix* (copyable commands, the same fix table as before for agents) and the details, e.g. the facts with missing files, which open their note. Buttons carry `aria-expanded` and say the status in words; arrow keys, Home and End move between them; search narrows checks and facts. The worker now passes the export's graph contract and TaskMem version to the panel (`Status.producer`, checked shapes only). The tab's *Health N* count is unchanged. No new access, commands, shortcuts or panels.
- **Setup form keeps settings it did not show (SETUP FORM FIX).** With the header's SSH button on and no SSH host, the panel's setup form showed only the SSH side and left *This computer* blank, so Save (or Enter) wrote an empty TaskMem command and vault over the saved local ones. Save now sends only the fields you changed (values filled in from tm-route's `route.json` are not written back unless edited), and the form fills the side the worker actually resolved. The message for that case explains that the header's SSH button reads a vault on another machine over SSH, separate from Orca's own remote connection, and that the monitor button reads the vault on this computer. With **follow the workspace** and an Orca remote workspace, when neither side is set up and no SSH host is set, the panel now reports this computer's problems instead of asking for an SSH host. The form says the SSH host needs a POSIX `sh` and a `tm`/`taskmem` command (a Windows SSH host is not supported). No new access, commands, shortcuts or panels.
- **SSH vault marked experimental (SSH EXPERIMENTAL).** The SSH host vault option is now labelled experimental: the Vault, SSH host, TaskMem command (SSH host) and Vault folder (SSH host) settings say *Experimental: reading a vault over SSH may need extra troubleshooting (SSH keys, known_hosts, PATH on the host)* with a link to the new [docs/ssh-vault.md](docs/ssh-vault.md); the setup form's heading reads *Another machine over SSH (experimental)* with the same line; the header's SSH vault button says *(experimental)* in its tooltip and screen-reader name. docs/ssh-vault.md is a troubleshooting checklist (`ssh -o BatchMode=yes`, `known_hosts` and `StrictHostKeyChecking`, the `tm` path on the host, a POSIX `sh`, Windows hosts through WSL, where TRAM's message and plugin log say what failed). Text only: no new access, commands, shortcuts or panels.
- **Antigravity fixes copy the installer (AGENT SETUP v2).** In the Health tab's Setup section, Antigravity's MCP server, session hooks and skill steps now copy `tm hooks install --client antigravity` (TaskMem's new installer, which writes `~/.gemini/config/mcp_config.json`, `hooks.json` and `skills.json` after backing them up), instead of `tm doctor --agents --fix-hint agy.*`. Fix ids TRAM does not know still ask TaskMem for the command. Needs the TaskMem version with `tm hooks install --client antigravity`. No new access, commands, shortcuts or panels.
- **Agent setup in the Health tab (AGENT SETUP).** A **Setup** section at the top of the Health tab lists each AI client TaskMem found on the computer the vault is read on (Claude Code, Codex, Antigravity) as *Codex — ready* or *Codex — 2 steps left*, with when it was last seen. Opening a row lists its failing checks (MCP server, session hooks, Codex hook trust, skill, long-tool lease), each with a button that copies the fix command (`tm hooks install --client claude`, `tm hooks install --client codex`, `tm hooks install --tool-lease`, `… --no-hooks` for a skill, or `tm doctor --agents --fix-hint <id>`, which prints the exact command with your paths) or the step to take (*Open Codex, run /hooks and trust the TaskMem entries*). On Windows with tm-route, Claude's MCP server and hooks point at `tm-route install-claude`. When the vault is read over SSH, the section says to run the commands on that host. The tab reads *Health N* for facts with warnings plus setup steps left, and its screen-reader name names both. Read-only, from TaskMem's `tram.graph/1.4` export (`producer.os`, `producer.agents`: statuses and fixed ids, no paths); the worker drops anything else. With an older TaskMem the section is hidden. The demo shows Claude Code ready and Codex with 2 steps left. No new access, commands, shortcuts or panels.
- **Codex agents count for the vault-split warning (CODEX SUPPORT).** TaskMem now has session hooks for OpenAI Codex (`tm hooks install --client codex`), so a Codex agent Orca runs in the focused workspace that has been active for 60 s without a live session node in the shown vault raises the same warning as a Claude Code or Antigravity CLI agent. Codex hooks are opt-in, so Codex agents count only while the shown vault has at least one Codex session node (`client: codex`, ended ones included): users who run Codex without TaskMem's hooks get no false warning. No new access, commands, shortcuts or panels.
- **Copy brief (COPY BRIEF).** A clipboard button in a task's note header and on every to-do row copies a hand-off brief for a fresh agent: TaskMem's own `tm task brief <id>` text, the same as its `task_brief` MCP tool (title and id, deliverable, acceptance, open subtasks, sibling tasks, dependencies, related memory facts, and how to start: `session_attach(node=<your node id>, task_id=…)` with the TASK LOCK rules, a `memory_recall` hint with the realm, `task_done` at the end). The worker runs it read-only when the button is pressed (request `tram.brief`), with the same checked `tm` as the export, or over SSH as one more fixed `sh -s` script; the task id must be a plain id. The outcome goes to the status line (to-do list: its screen-reader message): *Brief copied*, or *Brief not copied:* with TaskMem's error or *the clipboard refused it*. Briefs over 48 000 characters are cut with a note. Demo mode copies a synthetic brief in the same layout, marked as demo data, and runs nothing. Open subtasks and the attach lines come with TaskMem's COPY BRIEF change; an older TaskMem gives its older brief. No new access, commands, shortcuts or panels.
- **Vault switch notice stays 5 minutes.** *Switched to … · Undo* now stays for 5 minutes instead of 8 s (still kept while the pointer or focus is on it), so Undo is there when you look back. No new access, commands, shortcuts or panels.

## 0.7.4 (2026-12-13)

- **Graph layout, tree folding, filter sets, custom themes and big theme uploads past 64 KiB (SAVED SETS v2).** The graph layout (`graph.positions.v6`, ~40 KB on a vault of ~1000 notes, and the demo's `graph.positions.v6.demo`), the tree's expanded rows (`tree.expanded`), the filter (`filter`) and custom themes (`themes`) are now stored like saved selections: in parts when bigger than 32 KiB, the old plain format when small (and still read). Writes are queued one at a time and only the newest value per key is written; layout and folding saves wait 250 ms after the last change, so they never hold up the panel. A failed save or read shows *Graph layout not stored: …* (or *Tree folding* / *Filter*) in the status line and the plugin log, custom themes in the plugin log; a failed write keeps the previous value whole. Theme package uploads went in 256 KiB parts, so Orca refused every package over ~48 KiB (`too_large`); parts are now 32 KiB of base64 (up to 43 for a 1 MiB package). No new access, commands, shortcuts or panels.
- **Saved selections survive a reload (SAVED SETS).** On a vault of a few hundred notes, saving a named tree selection silently failed: the selection with its saved sets (each a full copy of the unticked notes) passed the 64 KiB that Orca's panel bridge allows per message, Orca refused the write (`too_large`) and the panel ignored the refusal, so the sets lived only in the open panel and were gone after a plugin reload or restart. A big selection is now stored in parts (`selection.part.*`, a small header under `selection` names them; written parts first, so a failed write keeps the previous value whole); a small one stays in the old format, so older versions still read it. A failed save or read now shows *Saved selections not stored: …* in the status line and in the plugin log, a save never replaces stored sets that could not be read, and fields a newer version stored are kept. The demo keeps its own ticks and sets (`selection.demo`), so *Untick everything* or a set saved in the demo no longer changes the vault's. No new access, commands, shortcuts or panels.
- **Who holds a task (TASK LOCK).** A task's note shows a line like *held by sub-claude-… +1 · active 3 min ago · lease ends 10:42* (or *lease ended …*, or *reserved for a handoff until …*), and its to-do row gets a small **held** / **lease ended** / **reserved** tag with that line as its tooltip and in the screen-reader label. Times are compared with this computer's clock when the view renders. Read-only, from TaskMem's `tram.graph/1.3` export (`holder`, `holders`, `holder_active`, `lease_until`, `reserved_until`); an older export shows no claim line. The demo graph is `tram.graph/1.3`, with two held tasks and one reserved. No new access, commands, shortcuts or panels.
- **Realm global always selected (GLOBAL PIN).** A pin toggle in the tree action bar (after *Tree ticks*), **on by default**, keeps the Realm global row and its live agents (sessions and sub-agents of realm global, also one under the task it holds) ticked, so the graph keeps showing working agents: *Untick everything*, unticking Realm global or a parent of an agent, and applying a saved selection (also one linked to an Orca project) leave them ticked. Their tree boxes are disabled and marked with a pin. Saved selections still store only your own ticks; the pin is laid on top, so turning it off shows what you ticked. The choice is kept with the selection in the plugin's storage. Disabled when the vault has no Realm global (e.g. the demo). The hidden-agents notice only counts agents the pin does not keep (another realm's), and its *Why?* says so. The To-do list and the Health tab are unchanged (no task or fact is pinned). No new access, commands, shortcuts or panels.
- **Demo mode for people without TaskMem.** When `tm` or the vault is not found, or the vault has no notes yet, the panel shows a *What is TaskMem?* card (what it adds, the install link with a copy button, how to point TRAM Kit at it) and **Try the demo**. The demo is a small synthetic graph (`src/worker/demo.ts`, about 40 notes, every key `demo-…`, realm `demo`) built by the worker in memory: no program runs, no file is read, no host is contacted, and the HARDEN checks on settings are untouched. It is marked everywhere: a **Demo data** badge in the header, *Demo data: synthetic notes, not a TaskMem vault* in the status line, and a line at the top of every note. One of its two agents works (it pulses, following the Motion setting) and one waits for you; Orca's real agents are never shown on it. Two of its facts carry memory health problems, so the Health tab can be tried too. **Leave demo** returns to the setup form. The choice is kept in the plugin's own storage (`demo.on`), and the demo's graph positions are saved apart from the vault's. No new access, commands, shortcuts, panels or settings.
- **Memory health tab (MEMORY HEALTH).** A third tab in the tree pane, **Tree | To-do | Health**, lists memory facts TaskMem flagged, grouped by problem: *Dead links*, *Missing files*, *Cites a superseded fact*, *Duplicates*, and *Links to closed work* (done, cancelled or archived targets; dimmed, often fine). Each row shows the fact's title, realm and the reasons; a click or Enter opens the fact's note. The tab reads *Health 12* when facts have warnings. Search, arrow keys, Home and End work as in the To-do list. Read-only: fix or archive facts with TaskMem. Needs TaskMem with `tram.graph/1.2` (`tm memory health`); with an older export the tab says so. No new access, commands, shortcuts or panels.
- **Catalog listing (no code, access or approval change).** `orca-plugin.json` gets a plugin `icon`, a `cover` and four `screenshots` (graph and task note, each in light and dark, shown by Orca's theme) for the plugin page on orca.dev, all in `listing/` (6 lossless WebP files, 623 KB, from the browser harness with a synthetic demo vault), and a shorter `description` that says TRAM Kit reads a TaskMem vault and never writes to it. These files ship with every install. `orca plugin inspect` lists the same grants as 0.7.2, so updating needs no new approval.
- **Shortcut for the sidebar: Ctrl+Shift+K (Cmd+Shift+K on macOS)** runs **TRAM: Show or hide the right sidebar** (Orca's built-in `sidebar.right.toggle`, the same as pressing TRAM's status bar item). No Orca default shortcut uses it; the file editor's own *Delete Line* is also Ctrl+Shift+K. Change or remove it in Orca's Settings → Shortcuts.
- **Long-tool lease status (LEASE HOOK).** The note of a live agent (session or sub-agent) and of a held task shows *Long-tool lease: on*, *off* or *unknown*: whether TaskMem's PreToolUse hook renews a task's lease while a long tool runs (without it, a tool running over 30 minutes can lose the task to another agent). When it is off or unknown, a button copies `tm hooks install --tool-lease` to run in a terminal (TaskMem backs up `~/.claude/settings.json` and adds only its own entry). Read-only, from the export only: TaskMem's optional `producer.tool_lease_hook` (TaskMem with contract 1.4), else *on* when a live agent's lease reaches past the 30-minute idle lease, else *unknown*. TRAM Kit never reads or writes Claude Code settings. The demo shows *on*. No new access, commands, shortcuts or panels.
- **Why the selection link button is off (SET LINK).** The tree pane's **link** button (link a saved selection to the focused Orca project) now says in its tooltip what is missing when it is disabled: no saved selection chosen, no Orca project detected (folder workspaces have none), or no `workspace:read` access. At start-up the panel no longer replaces a newer Orca context (e.g. the project the worker found meanwhile) with its first answer. README: how to link a set. No new access, commands, shortcuts or panels.
- **Demo edges in the browser harness (DEMO MODE v2, developer only).** The harness's demo status asked for too few pages, so the demo graph showed nodes without edges there; the worker's demo and real exports were never affected.
- **Updating to 0.7.4:** the access list is unchanged (no new capability and no new line in Orca's approval list; the shortcut falls under the existing *Its commands can act for you or your agents*). But the new keybinding is part of what Orca approves, so Orca asks for approval **once** when updating: run the printed `--approve <fingerprint>` command after checking that the only change is the keybinding `Mod+Shift+K`.
  The Long-tool lease line, the claim line and the to-do claim tags need TaskMem with `taskmem.contract/1.3` or newer (`tram.graph/1.3`; the lease hook flag comes with contract 1.4); the Health tab needs `tram.graph/1.2`. With an older TaskMem everything else works as before and those views say *unknown* or stay hidden.

## 0.7.3 (2026-12-13)

- **Split warning W1 sees live agents Orca has no session id for yet (#33).** A new terminal agent is kept and tracked by its terminal or pane until its session id arrives, the agents of its kind are listed again (up to 3 times), and when there is still no id the warning counts the sessions whose host matches this computer. So a live agent that writes to the other vault is warned about again.
- **W1 debug line (#33).** The plugin log gets `split W1: agents N (…) -> warn yes|no` when what W1 sees changes (at most once per 5 s); counts and yes/no only, never an id.
- **Vault switch notice and log (#33).** A vault button shows *Switched to … · Undo* for 8 s (kept while the pointer or focus is on it); Undo sets the previous vault again. The worker logs each switch (`vault switch <old> -> <new>`) with what triggered it (pointer, keyboard or Undo).
- **Vault buttons follow the setting (#33).** When the Vault setting changes in Settings or another window, every panel reads it again and redraws its vault buttons.
- **Updating: the access list is unchanged since 0.7.1**, so Orca installs 0.7.3 without a new approval.

## 0.7.2 (2026-12-13)

- **Hardening (#34): the four known limitations in README "Trust and access".** No new access, commands, shortcuts or panels.
  - *Settings the panel can write:* Orca gives the panel TRAM Kit's settings directly, so the worker now checks them each time it reads them. The `tm` setting must be an absolute path to an executable named `tm` or `taskmem` (`tm.exe` on Windows) that not everyone may write; the remote `tm` must be named `tm` or `taskmem` too, and the remote vault an absolute or `~/` path. The SSH host must be a plain host name, IP address or `~/.ssh/config` alias (optionally `user@`), and ssh now runs with `StrictHostKeyChecking=yes`: only hosts already in `known_hosts` (connect once with `ssh <host>` first). A change of the `tm`, vault or SSH host while the worker runs is written to the plugin log and shown in the status line (*TaskMem command changed at 10:32 (see the plugin log)*).
  - *Symlinks:* a note is read only when its real path is inside the vault's real path, on this computer and over SSH (`realpath` on the host). A `TaskMem/` or `Projects/` folder that is a symlink to outside the vault is no longer watched.
  - *SSH quoting:* the remote command is now always `sh -s` with the commands on stdin, so a fish or csh login shell no longer parses them.
  - *Build:* install scripts never run for the build tooling (`ignore-scripts=true` in `build/.npmrc`, `--ignore-scripts` in every workflow).
- **Hidden agents notice (#32).** When live agents (sessions and sub-agents) are left out of the graph by tree ticks or the type × state filter, the graph shows *“3 live agents hidden from the graph: unticked in the tree under Realm global.”* with **Show agents** (ticks only those agents and turns on only their filter cells; other ticks and saved selections stay as they are), **Why?** and a hide button (comes back only for a newly hidden agent). Agents are not shown automatically. The **Realm global** tree row now reads *agent sessions and global memory*.
- **README: Trust and access (#31).** Two diagrams (the components with the access each one uses, and where vault data goes). A table that explains each line of Orca's approval list, and a table of possible dangers with how the code handles them, with links to the code. Known limitations are listed openly. No plugin code change.
- **Build tooling moved out of the plugin folder (#30)** (no plugin change). `node build/deps.mjs install` installs `build/package.json` (TypeScript, esbuild, the graph libraries) in `~/.cache/tram-kit/build-deps/<lockfile hash>` instead of `build/node_modules`, which was 128 MB and made `orca plugin inspect .` fail with `plugin exceeds the 52428800-byte limit`. Type check with `node build/deps.mjs tsc -p .`. In an existing checkout, move `build/node_modules` out after pulling.
- **Updating: the access list is unchanged since 0.7.1** (`orca plugin inspect` shows the same grants), so Orca installs 0.7.2 without a new approval.
  If you set an SSH host, it must already be in `known_hosts` (connect once with `ssh <host>`), and a `tm` path you set must name a file called `tm` or `taskmem`; otherwise the setup form says what to fix.

## 0.7.1 (2026-12-12)

- **Removes `workspace:write` added in 0.7.0.** TRAM Kit asks only for its own storage and settings, `workspace:read` and `agent:read` again; it opens nothing in Orca. The worker's `tram.openTasks` and `tram.openWorkspace` handlers (`commands.run`, `workspace.open`) are gone.
- **Orca Tasks** is now the palette command **TRAM: Open Orca Tasks** (declarative `view.tasks`, no worker, no access; in Orca's palette, *Search everything*: Ctrl+K, Cmd+K on macOS). The To-do bar's Orca Tasks button is removed: a panel cannot run an Orca command without `workspace:write`.
- **Workspace name instead of Open workspace:** a to-do row, and the note view of a task or an agent, shows `Workspace: <name>` (the Orca workspace its agent runs in), a button that copies the name; hidden when Orca has placed none of its agents. The worker still sends only names, never workspace ids or paths. The greyed "approve the update" state is gone.
- **Status bar item:** TRAM shows `3 working · 1 waiting` in Orca's status bar (counts of 0 left out), amber while an agent waits for you, with a tooltip listing each agent with its TaskMem task codename, agent kind and workspace name. Pressing it shows or hides the right sidebar (Orca has no call to open one plugin's panel); the same is the new palette command **TRAM: Show or hide the right sidebar** (declarative `sidebar.right.toggle`, no default shortcut). Updated only on change, at most once a second. New setting **Status bar**: *While agents are active* (default, hidden when idle), *Always* (`TRAM idle`), *Off*.
- **Updating: 0.7.1 removes the `workspace:write` access added in 0.7.0.** Orca asks for approval again, but approving adds no new access:
  only the palette commands **TRAM: Show or hide the right sidebar** and **TRAM: Open Orca Tasks** and the **TRAM** status bar item.
  The Orca Tasks button and the Open workspace button are gone: open Orca Tasks with Ctrl+K (Cmd+K on macOS) → **TRAM: Open Orca Tasks**.
  Run the printed `--approve <fingerprint>` command once. If you are still on 0.6.x you can skip 0.7.0 and update straight to 0.7.1.
  Orca floor unchanged (status bar items need 1.4.248, the floor stays 1.4.291).

## 0.7.0 (2026-12-12)

- **Orca links:** an **Orca Tasks** button in the To-do tab bar opens Orca's Tasks view, and **Open workspace** (on a to-do row and in the note view of a task or an agent) shows the Orca workspace the task's agent runs in, when Orca knows it (TaskMem `session_id` matched with Orca's agent `sessionId`; hidden otherwise). Keyboard: Right and Left move between a to-do row and its buttons.
- **Theme downloads:** `christmas.zip` and `big-icons.zip` are attached to each GitHub release (stable links `releases/latest/download/<id>.zip` in the README and docs/themes.md; add one with **Add theme…**). A new workflow, `.github/workflows/theme-assets.yml`, builds each `themes/<id>/` from the release tag, checks it with `tools/check-theme.mjs` and uploads it when a release is published. The zips stay out of the repository because Orca ships every file in the plugin folder. No plugin code change.
- **To-do list shows only ticked tasks:** the To-do tab lists a task only when its own box is ticked in the tree, as the graph does, whatever the "Tree ticks" reach (it used to show every task because the reach defaults to graph only). A partly ticked project, wave or task does not pull in its unticked children. A scope line above the list says what it shows (`From ticked tree items · 4 of 65 tasks`, or that everything is ticked and how to narrow). Open / In progress / Done today and search work on top, unchanged.
- **Updating: 0.7.0 adds the `workspace:write` access.** Orca shows a new access line when updating:
  "Open and rename your workspaces, hide projects from the sidebar or show them again, focus their terminals, open their files in Orca, and run its built-in commands".
  TRAM uses it only for the **Orca Tasks** and **Open workspace** buttons (`commands.run` `view.tasks` and `workspace.open`); it does not rename, hide, focus or open files.
  Approve the new access with the printed `--approve <fingerprint>` command once (the plugin content changed too). Until it is approved the Orca Tasks button is greyed with a tooltip and Open workspace stays hidden; everything else works as before.
  Orca floor unchanged (`workspace:write` needs 1.4.248, the floor stays 1.4.291).

## 0.6.9 (2026-12-12)

- **Big icons theme** (`themes/big-icons/`, a `tram.theme/1` package for low vision): nodes 1.8 times larger as plain bold silhouettes with a thick outline (one shape per kind: circle, page, diamond, square, triangle; no marks inside), thicker lines, labels in Orca's text colour; the state is the node's colour, which stays Follow Orca's (High contrast graph strengthens it), and the legend, note view, To-do list and tree tooltips name it in words. Unlike Text size it enlarges the graph's nodes, not text; the two combine. Add it with **Add theme…** after `node tools/build-theme-zip.mjs themes/big-icons --out big-icons.zip`. No plugin code change.
- **Updating:** updating to 0.6.9 asks for approval again, because the plugin's content changed
  (new access fingerprint: the Big icons theme package is added under `themes/big-icons/`).
  Run the printed `--approve <fingerprint>` command once. No capability, command, panel or setting change.

## 0.6.8 (2026-12-12)

- **To-do list:** a Tree | To-do tab in the tree pane lists tasks by project and wave (codename, state, progress, priority, size) with Open / In progress / Done today filters, search, keyboard navigation and copy codename; read-only, the last view is remembered.
- **Large text and 200% UI zoom:** search results open under the header however many rows it wraps to; a long type label no longer hides the result title; the To-do search box keeps room for its placeholder; toolbar icons grow with Text size; the stacked tree/to-do pane keeps room for some rows; when the panes would get less than 18rem (a drawer open at 200%), the panel scrolls instead of drawing over the status line; the focused tree shows a 2px ring even with no row selected.
- **Name boxes keep focus:** the tree pane's selection name (and the filter drawer's) no longer loses focus a moment after you click into it while agents are active: agent status changes and new exports redraw the toolbar around the box instead of replacing it. The theme editor, the setup form and focused toolbar buttons and filter boxes also keep focus through redraws.
- **Update runners report plugins Orca will not run:** after each hourly `plugin update` (and in a dry run) the Linux and Windows runners read `plugin list --json`; a plugin in `status: error` (for example after a breaking Orca update) or `needsReconsent` is logged every run and notified once per change.
- **Orca floor test:** `test/engines-floor.test.ts` keeps `engines.orca` at or above every manifest field and host method TRAM uses; README gains an "Orca updates" patch flow (docs/orca-compat.md).
- **Updating:** updating to 0.6.8 asks for approval again, because the plugin's content changed
  (new access fingerprint: the to-do view, the focus fix and the large-text layout add and change
  panel files). Run the printed `--approve <fingerprint>` command once. No capability, command, panel or setting change.

## 0.6.7 (2026-12-12)

- **Follow workspace** picks the right vault for a workspace on another machine: it matches the
  focused workspace by id only, so a workspace that runs elsewhere (not in this computer's
  workspace list) reads the SSH host's vault instead of this computer's. For a workspace on this
  computer it follows tm-route's `mode` in `~/.taskmem/route.json` (`local` by default). The
  first export waits briefly for the focused workspace. Only setting descriptions changed (#12).
- **Split warning:** a line above the status line, and a marked vault button, when agents write to
  a vault the panel does not show: tm-route's `mode` sends this computer's agents to the other
  vault, or a Claude Code or Antigravity CLI agent in the focused workspace has been active for
  60 s with no live TaskMem session in the shown vault (e.g. a `TASKMEM_ROUTE` override). Other
  agents have no TaskMem hooks and are ignored (#14).
- **tram.graph/1.1:** reads `host` on session and sub nodes and `producer.host`. The split
  warning says where the agents run (this computer or the SSH host), live sessions from other
  machines never warn, and the note view shows an `on <host>` chip on agent nodes. Host data
  needs TaskMem with `tram.graph/1.1` exports; with `tram.graph/1` the plugin behaves as before
  (#17).
- **Dependencies:** `tools/deps-table.mjs` writes [docs/dependencies.md](docs/dependencies.md): every
  package in `build/package-lock.json`, whether it ships in `panel/vendor` (from the esbuild
  metafile; Lucide icons count as shipped), latest npm version, licence and OSV.dev advisories,
  plus the Babel regenerator-runtime helper inlined in sigma and @sigma/node-image. It exits
  non-zero on an advisory in shipped code. The Dependencies workflow runs it daily and on lockfile
  changes, fails pull requests on shipped advisories, and opens one issue for them (#15).
- **Notices:** `panel/vendor/THIRD_PARTY_NOTICES.txt` now includes @sigma/node-image,
  lucide-static and the regenerator-runtime helper (shipped content changes) (#15).
- `build/bundle-options.mjs` holds the esbuild options `build/build.mjs` and the table share (#15).
- **Repository:** the CI and Orca watch workflows pin `actions/checkout` and `actions/setup-node`
  by commit SHA like the Dependencies workflow, and the README has CI, Dependencies, release and
  licence badges (#16).
- **README:** a hero GIF and screenshots (light, dark, colour-blind theme, high contrast, text
  size 150 %) from the harness with a synthetic demo vault, and a What it is / What you see /
  Install / Settings order. The images live on the `readme-media` branch, outside the plugin folder
  Orca installs and hashes (#18).

## 0.6.6 (2026-12-12)

- **Settings:** **Text size** (Follow Orca, Follow editor font, 90 % to 150 %) scales every text
  in the panel and the graph's labels; the panel's CSS sizes are now in `rem` from one root size.
  At 150 % in a 420 px panel the header wraps to two rows, the note goes under the tree and the
  tree keeps its toolbar and rows. Follow editor font reads Orca's editor typography
  (`editor.readTypography`, no new capability) and follows editor zoom.
- **Settings:** **High contrast graph** (Off, On, Follow system) lifts graph labels to 4.5:1 and
  links, archived and cancelled notes to 3:1 on the graph background (light theme: link edges
  1.56 → 3.00, archived 2.30 → 3.00, cancelled 2.69 → 3.61, dimming 1.26 → 2.01) and draws links
  1.5 × thicker, on top of any theme, the colour-blind built-ins and forced colours included.
  Follow system turns it on with prefers-contrast: more or forced colours.
- Both settings apply at once, like Motion, without a new export. The display settings moved out
  of `main.js` into `panel/tram/prefs.js`; unit tests cover the setting resolution, the contrast
  targets on every built-in theme and the forced-colours path of the theme base.
- **Graph:** edges stay thin lines on small graphs. Edge widths now scale with the layout like
  node sizes; on a 10-note vault they drew as 12–36 px bands. No capability, command or panel
  change.
- **Windows:** a TaskMem command setting that Windows cannot start without a shell (a `.cmd`,
  `.bat`, script or extensionless file) now shows "no executable at …" instead of failing the
  export with `spawn EINVAL` / `spawn EFTYPE`; use `tm.exe` (tm-route's venv `Scripts\tm.exe`).
- **Tests** run on Windows (`orca plugin test`, and a Windows job in CI): the worker tests start
  the fake `tm` through node there and use an empty temporary home, so they no longer read the
  test machine's `~/.taskmem/route.json` and its vault over SSH; the end-to-end fake-ssh test is
  skipped on Windows (it needs a POSIX `ssh` script), with the reason in the test.

## 0.6.5 (2026-12-12)

- **Themes:** two built-in colour-blind safe themes in the theme drawer, light and dark:
  "Colour-blind safe" keeps the five stage colours apart for protanopia, deuteranopia and
  tritanopia (smallest CIEDE2000 between stage colours about 19 under each simulation, was 1.1
  for protanopia in the default dark palette); "Colour-blind safe: blue-yellow (tritan)" is tuned
  for tritanopia. They cannot be edited or removed; "New theme" copies them. `node tools/cvd.mjs`
  prints the table; `test/cvd.test.ts` keeps it above 15.
- **Graph:** a waiting / blocked task shows an hourglass icon (legend: "Task, waiting"), so that
  state no longer rests on colour alone.
- **Accessibility:** with forced colours on (Windows contrast themes) the graph takes the
  system's background and text colours (label contrast 1.25:1 to 21:1 in headless Chromium) and
  re-themes when they toggle; stage dots, legend shapes and theme chips keep their colours, and
  checked buttons, the selected tree row and the search result use the system highlight. When the
  system asks for more contrast, muted text and borders move towards the body text. The header
  toolbar wraps, so no button is clipped at a narrow width or 150 % / 200 % UI zoom.
- **Panel:** the TRAM panel has its own activity-bar icon, a tram car front with a pantograph
  (inline SVG path, source in `docs/icon/tram-panel-icon.svg`), instead of the built-in `blocks`
  icon. The panel id and title are unchanged.
- **Orca compatibility:** the worker checks at start that this Orca has the host API and methods
  TRAM Kit uses (one log line, `tram.compat`), and turns a feature off instead of calling a missing
  method; the panel shows a message instead of going blank when Orca's bridge is broken, and a
  degraded report in the footer. See `docs/orca-compat.md`.
- **CI:** type-checks the plugin with `tsc` against a committed copy of the Orca plugin typings
  (`tools/ci/orca-types/`, `node tools/ci/orca-types.mjs install|check|update`); the release
  script fails when the copy differs from the local Orca. A new daily **Orca watch** workflow
  (`.github/workflows/orca-watch.yml`) diffs the newest Orca release's plugin typings with that
  copy, without installing Orca, and opens one issue per Orca version that changes them
  (`orca-breaking` when a line TRAM Kit uses changed). Build tools updated (TypeScript 7.0.2,
  lucide-static 1.89.0).
- **Updating:** updating to 0.6.5 asks for approval again, because the plugin's content changed
  (new access fingerprint; the panel icon is new in the manifest). Run the printed
  `--approve <fingerprint>` command once. No capability, command or setting change.

## 0.6.4 (2026-12-12)

- **Settings:** a new Motion setting for the panel's animation (the pulse or sparkle of working
  agents, gliding agents, fades, camera moves and snowfall): Follow system (default, the old
  behaviour: still when the system asks for reduced motion, as Windows does with "Animation
  effects" off), Always or Never. It applies live, without a new export.
- **Updating:** because a setting was added, updating to 0.6.4 asks for approval again; run the
  printed `--approve <fingerprint>` command once. No capability, command or panel change.

## 0.6.3 (2026-12-12)

- **Graph:** the working-agent pulse (rings or sparkles) and the snowfall line up with the nodes
  when `devicePixelRatio` is not 1 (Orca zoomed, a scaled display, Windows). Both overlay canvases
  are now sized by CSS, and snow also resizes when only the stage height changes. No capability,
  command or panel change.

## 0.6.2 (2026-12-12)

- **Themes:** "Add theme…" in the theme drawer opens a file picker for a `tram.theme/1` .zip;
  added themes can be removed. The `themePackage` path setting is gone: a path left there is
  imported once at start, then cleared. No new capability, command or panel.
- **Christmas theme 0.3.0:** redrawn snow globe, tree and workshop, plus an archived workshop.
- **Graph:** agents keep clear of the nodes they sit next to (no overlaps in the harness runs),
  and the graph refits on the first frame after a resize.
- **Contract:** reads `tram.graph/1` and `/2`; another major shows which side to update
  (TRAM Kit or TaskMem).
- **Repo:** install, privacy and screenshot sections in the README, CONTRIBUTING and SECURITY,
  author and homepage in `orca-plugin.json`, GitHub Actions CI (vendor build, CSP check, tests).
