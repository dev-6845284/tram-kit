# Changelog

Releases are the `vX.Y.Z` tags.

## 0.8.0 (2026-12-16) - first public release

- Health tab is now a checklist: a GO / HOLD verdict, then Agents, Vault & source and Memory groups with a status light per check and a copyable fix.
- Health tab shows agent setup for Claude Code, Codex and Antigravity, with the command that fixes each missing step. Needs TaskMem with `tram.graph/1.4`.
- Antigravity fixes copy `tm hooks install --client antigravity`.
- Codex agents now count for the vault split warning, once the shown vault has a Codex session.
- Copy brief: a button on each task copies TaskMem's hand-off brief for a fresh agent.
- The setup form no longer clears the saved local settings when you save the SSH side.
- Reading a vault over SSH is marked experimental, with a troubleshooting guide: [docs/ssh-vault.md](docs/ssh-vault.md).
- The vault switch notice with Undo stays for 5 minutes instead of 8 seconds.

## 0.7.4 (2026-12-13)

- Saved selections, graph layout, tree folding, filter and custom themes no longer get lost on a large vault.
- Theme packages over about 48 KiB can be imported.
- A task's note and to-do row show who holds the task and when the lease ends. Needs TaskMem with `tram.graph/1.3`.
- *Realm global always selected* (on by default) keeps live agents ticked in the tree.
- Demo mode for people without TaskMem: a synthetic graph, clearly marked as demo data.
- Health tab lists memory facts with problems (dead links, missing files, duplicates, …). Needs `tram.graph/1.2`.
- Agent and held-task notes show whether TaskMem's long-tool lease hook is on, with the command to turn it on.
- The selection link button says why it is disabled.
- New shortcut Ctrl+Shift+K (Cmd+Shift+K on macOS) shows or hides the right sidebar.
- Catalog icon, cover and screenshots for the plugin page.
- Updating: Orca asks for approval once, because of the new shortcut. Access is unchanged.

## 0.7.3 (2026-12-13)

- The vault split warning also catches new agents Orca has no session id for yet.
- A vault switch shows *Switched to … · Undo*, and the switch is logged.
- Vault buttons follow the setting when it changes in Settings or another window.

## 0.7.2 (2026-12-13)

- Hardening: the worker checks the `tm` path, vault and SSH host every time it reads them; SSH requires a host already in `known_hosts`; notes outside the vault's real path are refused; remote commands always run through `sh -s`.
- A notice when live agents are hidden from the graph, with **Show agents**.
- README: Trust and access section.
- Updating: if you set an SSH host, connect once with `ssh <host>` first so it is in `known_hosts`.

## 0.7.1 (2026-12-12)

- Access: `workspace:write` (added in 0.7.0) is removed again.
- Orca Tasks is now the palette command *TRAM: Open Orca Tasks*.
- To-do rows and notes show the agent's workspace name; pressing it copies the name.
- Status bar item: `3 working · 1 waiting`, amber while an agent waits. New **Status bar** setting.
- New palette command *TRAM: Show or hide the right sidebar*.
- Updating: Orca asks for approval once (new commands and status bar item).

## 0.7.0 (2026-12-12)

- Access: adds `workspace:write`, for an Orca Tasks button and Open workspace. (Removed in 0.7.1.)
- Theme zips (`christmas.zip`, `big-icons.zip`) are attached to each release.
- The To-do tab lists only tasks ticked in the tree.

## 0.6.9 (2026-12-12)

- Big icons theme for low vision: large plain nodes and thicker lines.

## 0.6.8 (2026-12-12)

- To-do tab: tasks by project and wave, with filters, search and keyboard navigation.
- Layout fixes for large text and 200 % UI zoom.
- Name boxes keep focus while agents are active.
- The scheduled update runners report plugins Orca will not run.

## 0.6.7 (2026-12-12)

- *Follow workspace* picks the SSH host's vault for a workspace on another machine.
- Vault split warning: shown when agents write to a vault the panel does not show.
- Agent notes show which machine the agent runs on. Needs `tram.graph/1.1`.
- Daily dependency and advisory check.
- README screenshots and badges.

## 0.6.6 (2026-12-12)

- New **Text size** setting (Follow Orca, Follow editor font, 90 % to 150 %).
- New **High contrast graph** setting (Off, On, Follow system).
- Edges stay thin lines on small graphs.
- Windows: a TaskMem command that needs a shell now shows a clear error; use `tm.exe`.

## 0.6.5 (2026-12-12)

- Two colour-blind safe themes.
- Waiting tasks show an hourglass icon, not only a colour.
- Forced colours (Windows contrast themes) and "more contrast" are supported.
- The panel has its own tram icon.
- The worker checks Orca compatibility at start and turns missing features off instead of failing.

## 0.6.4 (2026-12-12)

- New **Motion** setting: Follow system, Always or Never.

## 0.6.3 (2026-12-12)

- The agent pulse and snowfall line up with nodes on scaled displays.

## 0.6.2 (2026-12-12)

- **Add theme…** imports a theme `.zip` with a file picker; imported themes can be removed.
- Christmas theme 0.3.0.
- Agents keep clear of nearby nodes; the graph refits after a resize.
