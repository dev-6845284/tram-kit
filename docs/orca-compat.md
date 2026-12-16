# Orca compatibility

How TRAM Kit notices and handles an Orca update that changes the plugin API. Orca updates almost
daily and `engines.orca` accepts only a floor (`>=x.y.z`), so TRAM Kit cannot exclude a future Orca.

## What Orca offers

| Mechanism | What it means for TRAM Kit |
| --- | --- |
| `engines.orca` | Required, exactly `>=x.y.z`; no upper bound. Keep it at the newest Orca release whose features TRAM uses. |
| `pluginApi` | Host API major (1). A host API 2 would be the real breaking event; the self-check flags it. |
| `orca.api` `{major, minor}` | Read at start. The minor tells which methods exist. |
| `orca.host.has(method)` | Feature detection. `validate` treats a guarded call to an unknown method as a warning, not an error. |
| Strict params | An unknown param field is refused (`invalid_params`). Never send newer fields without checking. |
| `orca plugin validate` | Loads the manifest the way Orca will and checks literal `host.call('…')` names. Removed events, capabilities and manifest fields are errors; a removed method in guarded code is only a warning, so read the warnings. Names passed through variables are not checked. |
| `orca plugin test` | Runs the tests with that Orca's own `mockHost` / `mountWorker`. |
| Plugin typings | Committed in Orca's repository, so a release can be diffed without installing it. |
| Consent | `needsReconsent` when the consent fingerprint changes; the plugin stops until approved again. |

**How a break shows up:**

| Break | When | What the user sees |
| --- | --- | --- |
| Removed manifest field, event name or capability kind | Load time; no plugin code runs | Panel gone or empty; reason in `orca plugin list`. The update runner reports it. |
| `engines.orca` above the running Orca | Load time | Same as above. |
| Removed host method | Runtime, `unknown_method` | The self-check turns that feature off and logs it. |
| Removed worker API member | `activate()` throws | Every panel request fails. |
| Removed frame API | Panel load | The panel shows "TRAM Kit does not fit this Orca version". |
| Changed payload shape | Runtime, silently wrong | Wrong or empty agent status. Parsing is null-tolerant. |
| Changed consent fingerprint | Load time | Plugin stopped until approved again. |

## What TRAM Kit uses

Manifest: `manifestVersion: 2`, `engines.orca >=1.4.291`, `execution: trusted-worker`,
`pluginApi: 1`, one `html` panel with `whenHidden: keep`, settings, two declarative commands, one
keybinding, one status bar item, events `workspace.changed` and `agent.status.changed`,
capabilities `storage:own`, `settings:own`, `workspace:read`, `agent:read`.

| Surface | Used for | Guard |
| --- | --- | --- |
| Worker `panels.handle`, `panels.post` | `tram.*` requests and pushes | Self-check: core |
| Worker `settings`, `storage`, `events.on` | Config, imported themes, Orca events | Self-check: core, plus capability |
| `workspace.list` (host API 1.3) | Focused project and host | `host.has`; feature turns off |
| `project.list` (1.7) | Project names | `host.has`; skipped |
| `agents.list` (1.2; per workspace 1.10) | Agent status, workspace names | `host.has`, `orca.api.minor` |
| `editor.readTypography` | *Text size: Follow editor font* | `host.has` |
| `statusBar.update` | Status bar item | `host.has` |
| Commands `sidebar.right.toggle`, `view.tasks` | Palette, shortcut, status bar press | Orca refuses the manifest at validate if an action is gone |
| Frame `plugin.request`, `plugin.on`, `storage`, `on('theme')`, `--orca-*` CSS variables | Panel | `panel/tram/compat.js`; fallback colours |
| Payload fields (`agent.status.changed.sessionId`, `workspace.list` rows, …) | Agent and workspace matching | Null-tolerant parsing; typings diff |

`tools/ci/orca-upstream.mjs` (`TOUCHPOINTS`) lists the names the typings diff watches.
`test/engines-floor.test.ts` keeps `engines.orca` at or above the Orca release of every manifest
field and literal host method TRAM uses; a new call without a recorded floor fails.

## Detection

- **Daily typings diff, before the update arrives.** `.github/workflows/orca-watch.yml` runs
  `node tools/ci/orca-upstream.mjs latest`, which compares the newest Orca release's typings with
  `tools/ci/orca-types`. Exit 0: same; 1: changed, nothing TRAM uses; 3: something TRAM uses
  changed. It opens one issue per Orca version (label `orca-api` or `orca-breaking`).
- **Pinned typings check.** `node tools/ci/orca-types.mjs check` (part of the release checks) fails
  when the local Orca's typings differ from the pinned copy.
- **Runtime self-check.** `src/worker/compat.ts` checks `orca.api.major`, the core worker members
  and `host.has` for each host method at start. It logs `compat ok (host API 1.x)` or what is
  missing. `panel/tram/compat.js` checks `window.orca` first and shows a footer notice.
- **Update runners.** After `orca plugin update --all`, both runners in `tools/updates` read
  `orca plugin list --json` and report every plugin with `status: error` or `needsReconsent`
  (logged on each run, notified once per change). This catches load-time breaks, where no plugin
  code runs.

## When the watch fires

1. Read the diff in the issue. Treat Orca's release notes as a hint only.
2. Once the local Orca has the new version: `node tools/ci/orca-types.mjs update`,
   `orca-ide plugin validate .` (read the warnings too), `orca-ide plugin test .`, `tsc -p .`, and
   look at the panel.
3. Fix with feature detection (`host.has`, or `orca.api.minor` for a payload change), so one TRAM
   version runs on both Orcas.
4. Patch bump and release (CONTRIBUTING.md, "Release"). Machines pick it up within an hour.
5. Raise `engines.orca` only when an old path is dropped.

A fix must not grow capabilities: an update that grows access stops at `approval_required` and the
old version keeps running. As a last resort, a machine can install a known-good TRAM from its tag
ref until the fix ships. Holding Orca back is not recommended.
