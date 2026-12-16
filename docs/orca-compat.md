# Orca compatibility: detecting and handling breaking Orca updates

Status: design note. The self-check, panel guard and daily Orca watch shipped in 0.6.5; the
update runners' plugin status check and the engines floor test followed (plan steps 3 and 4).
Plan step 5 and the open questions remain. 2026-12-12.
Orca installed: 1.4.306 (host API 1.10); newest release 1.4.308, same typings.
TaskMem task: ORCA COMPAT (`icxx5fsjmxk3jt7w`).

Question: how do we notice that an Orca update changed the worker, panel or plugin API in a way
that breaks TRAM Kit, and what happens then?

## 1. What Orca gives us (checked on 1.4.306)

Sources: `orca-ide skills get orca-plugin-authoring` (guide plus the `manifest`, `host-api` and
`cli` references), the pinned typings in `tools/ci/orca-types`, the Orca loader code in the
installed app, and experiments with `orca plugin validate` on a scratch copy.

| Mechanism | What it does | What it means for us |
| --- | --- | --- |
| `engines.orca` | Required. Must be exactly `">=x.y.z"`: `validate` refuses `<`, `^` and ranges (tried `>=1.4.291 <1.5.0`, `^1.4.291`). The loader checks it with semver and marks the plugin `error: requires Orca >=x (this is y)`. | Only a **floor**. There is no upper bound, so we cannot say "not tested on newer Orca". Raise the floor to the newest `Since` we use. Today `>=1.4.291` covers host API 1.7 (`project.list`). |
| `manifestVersion` | 2. A newer Orca can still read 2. An older Orca refuses a higher number with "requires Orca support for manifest format N". | A format 3 only matters when *we* move to it. |
| `pluginApi` | Host API **major** the plugin targets (1, the default). | A host API 2 would be the real breaking event. Nothing in 1.4.306 refuses a plugin over it. The worker self-check (below) flags a major that is not 1. |
| `orca.api` `{major, minor}` | Host API this Orca implements, on worker and frame. | Read at start. Minor tells which `Since` methods exist. |
| `orca.host.has(method)` | Synchronous: does this Orca offer the method on this surface. | The feature-detection primitive. `validate` knows it: a guarded call to an unknown method is a **warning**, not an error. |
| Strict params | A param field this Orca does not know is refused with `invalid_params`. | Never send newer fields without checking `has`/minor. |
| Error codes | `unknown_method`, `not_permitted`, `capability_denied`, `invalid_params`, … The set is open (treat unknown codes as `action_failed`). | A removed method shows up at runtime as a rejected call with `unknown_method`. |
| `orca plugin validate` | Loads the manifest the way Orca will. It also checks each literal `host.call('name')`, including `this.host.call('…')` in `orca-context.ts`. An unknown method is an **error** ("Host API 1.10 does not have; it is unreleased or misspelled"), but only a **warning** when the file also calls `orca.host.has` ("which may guard it"), as `orca-context.ts` does. A method newer than `engines.orca` or on the wrong surface is a warning. Manifest fields newer than `engines.orca` are an error naming the release they need. Host calls are checked only in the first 64 files the entries load. Unknown manifest keys and event names are refused at every level. | Run against a new Orca, it catches removed events, capability kinds and manifest fields as errors. A removed host method in TRAM's guarded worker code shows only as a warning (checked 2026-12-12 with a fake `project.listAll` in a scratch copy): read the warnings. It does **not** see a method name passed through a variable (`const h = orca.host; h.call(x)` slips past). |
| `orca plugin test` | Runs our tests with Orca's own `mockHost`/`mountWorker` from *that* Orca. | A smoke test of the worker contract against the installed Orca. |
| `orca plugin types` | Writes the typings for this Orca. The same files are committed in stablyai/orca under `resources/plugins/types/*.d.ts` and `resources/plugins/declarative/*.d.ts`. | We can diff an Orca release's typings **without installing it** (prototype: `tools/ci/orca-upstream.mjs`). |
| Consent | `needsReconsent` is true when the stored consent fingerprint differs from the current one. The fingerprint hashes capabilities, execution, `main`, command replacements and the content hash. | An Orca update that changes how the fingerprint is made, or how capabilities are described, could ask for approval again for every plugin. Until someone approves, TRAM does not run. `plugin list --json` shows `status` and `needsReconsent`. |
| Rollback | The app has `plugins:rollbackMarketplacePlugin` / `getRollbackVersion` (marketplace or catalog installs). | Once TRAM Kit is in a catalog, a person can roll TRAM back in Orca's UI. Tag installs: reinstall an older tag (pinned, never moves). |
| Release notes | One prose GitHub release per version, released almost daily (1.4.301 to 1.4.307 in four days). No plugin-API section, no deprecation policy, PR numbers inline. | Notes are a hint for a person, not a signal for a machine. The typings diff is the signal. Treat the notes as untrusted text. |

**What happens on an Orca update, by kind of break:**

| Break | When it hits | What the user sees today |
| --- | --- | --- |
| Removed or renamed manifest field, event name (`workspace.changed`, `agent.status.changed`) or capability kind | Load time. The manifest is invalid, so the plugin goes to `status: error` and **no plugin code runs**. | The TRAM panel disappears or stays empty. The reason is only in `orca plugin list`. |
| `engines.orca` above the running Orca (only after *our* release) | Load time, `error: requires Orca …` | Same as above. The hourly `plugin update` installs it anyway. |
| Removed host method (`workspace.list`, `project.list`, `agents.list`) | Runtime: the call rejects with `unknown_method` | Without the prototype: a log line, and the project selection or agent status quietly does nothing. |
| Removed or renamed worker API member (`panels.handle`, `settings.onDidChange`, …) | `activate()` throws | Worker crash. Every panel request fails, and the panel shows "The export failed" or nothing. |
| Removed or renamed frame API (`window.orca.plugin.request`, `storage`, `on('theme')`) | Panel module top level throws | Blank panel. The error is only in DevTools. |
| Changed payload shape (`agent.status.changed.sessionId`, `workspace.list` rows) | Runtime, silently wrong | Wrong or empty agent status. Nothing is reported. |
| Theme CSS variables (`--orca-foreground`, `--orca-background`, `dark` class) | Render | Already falls back to built-in colours (`themes.js`). |
| Changed fingerprint (`needsReconsent`) | Load time | Plugin stopped until someone re-approves it in Orca. |

## 2. What TRAM Kit depends on

Manifest: `manifestVersion: 2`, `engines.orca >=1.4.291`, `execution: trusted-worker`,
`pluginApi: 1`, `main: src/worker/index.ts` (Orca transpiles it), one `ui: "html"` panel with
`whenHidden: keep`, 8 settings (string and enum, with `enumLabels`), events `workspace.changed` and
`agent.status.changed`, capabilities `storage:own`, `settings:own`, `workspace:read` and
`agent:read`.

| Surface | Used | Feature-detected before this branch | After the prototype |
| --- | --- | --- | --- |
| Worker `orca.panels.handle` | 12 handlers `tram.*` | no | self-check: core |
| Worker `orca.panels.post` | `tram.status/updated/context/themes/motion` | no | core |
| Worker `orca.settings.get/set/onDidChange` | config, motion, legacy theme path | no | core |
| Worker `orca.storage.get/set` | imported themes | no (errors caught) | core |
| Worker `orca.events.on` | `workspace.changed`, `agent.status.changed` | capability only (`grantedCapabilities`) | core, plus capability |
| Worker `orca.host.call('workspace.list')` (host API 1.3) | focused project and host | capability only | `host.has`, the feature turns off |
| Worker `orca.host.call('project.list')` (1.7) | project names | capability only | `host.has`, skipped |
| Worker `orca.host.call('agents.list')` (1.2) | initial agent status | capability only | `host.has`, the feature turns off |
| Worker `orca.host.call('agents.list', { workspaceId })` (1.10) | agents of busy workspaces, once at start (workspace names) | `orca.api.minor` | skipped below 1.10 |
| Declarative commands `tram.toggleSidebar` (`sidebar.right.toggle`), `tram.openTasks` (`view.tasks`) | palette, status bar press | none (Orca runs them; no worker, no capability) | an Orca without the action refuses the manifest at validate |
| Worker `orca.grantedCapabilities`, `orca.log`, `orca.api` | | `orca.api` not read | self-check reads `api` |
| Payload fields | `workspace.changed.context.{workspaceId,displayName,branch}`, `agent.status.changed.{sessionId,state,receivedAt}` (`sessionId` since host API 1.8), `workspace.list` rows `{id,name,project,projectId,branch,hostId}`, `project.list` `{id,name,hidden}` | null-tolerant | unchanged (covered by the typings diff) |
| Frame `window.orca.plugin.request` | 16 call sites, with timeouts (`LONG`) | no | `frameProblems()`: message in the panel |
| Frame `window.orca.plugin.on` | 5 events | no | same |
| Frame `window.orca.storage.get/set` | view state, themes, snow | no (errors caught) | same |
| Frame `window.orca.on('theme')`, `--orca-*` CSS variables, `html.dark/light` | re-theme | fallback colours | `on` checked |
| Not Orca, but a contract | `tm export graph` (`tram.graph/1`, `SUPPORTED_MAJORS`) | yes (`contract.ts`) | — |

## 3. Detection: options and the pick

1. **Typings diff against Orca releases, without Orca** *(prototype, recommended)*.
   `node tools/ci/orca-upstream.mjs [vX.Y.Z|latest]` downloads the release's committed typings,
   puts them together the way `orca plugin types` does (verified: v1.4.306 and v1.4.307 match the
   pinned copy byte for byte, apart from the header line), and compares. Exit 0 means the same, 1
   means changed but nothing TRAM uses, 3 means a line TRAM uses was removed or changed
   (`TOUCHPOINTS`). `.github/workflows/orca-watch.yml` runs it daily and opens one issue per Orca
   version (label `orca-api` or `orca-breaking`). This is the earliest warning: it arrives before
   the Orca auto-update reaches the machines, since Orca's updater lags the GitHub release.
2. **Pinned typings check** *(on `ci-tsc`)*. `tools/ci/orca-types.mjs check` in `release.mjs`
   fails when the local Orca's typings differ from the pinned copy. Keep it: it stops a release
   built against stale typings. It needs a local Orca, so it cannot run on CI.
3. **`validate` and `test` against the new Orca** *(manual today)*. Catches removed methods,
   events and manifest fields, and runs the worker against Orca's own mock host. It runs locally,
   right after an Orca update. Recommended as the routine when the watch fires, and wanted as a
   post-update hook on the machines (step 6).
4. **Runtime self-check** *(prototype)*. `src/worker/compat.ts`: at `activate`, it checks
   `orca.api.major`, the core worker members, and `host.has` for each consented host method. It
   logs one line (`compat ok (host API 1.10)` or `compat degraded/BROKEN …`) and answers
   `tram.compat`. `panel/tram/compat.js` checks `window.orca` before anything else and shows the
   footer notice ("this Orca lacks: …"). This is the only layer that works on users' machines with
   no CI.
5. **`engines.orca` upper bound**: **not possible** (Orca refuses anything but `>=x.y.z`).
   Rejected. Keep the floor honest instead (validate warns when a call is newer than the floor).
6. **Machine-side status check** *(built)*. After `orca plugin update --all` (and in `--dry-run`
   / `-DryRun`) both runners in `tools/updates` read `orca plugin list --json`. Every installed,
   not bundled plugin with `status: error` or `needsReconsent: true` is logged on each run
   (`PLUGIN NOT RUNNING: <key>: <reason>`) and raises one desktop notification, repeated only
   when the set of problems changes (state file `$XDG_STATE_HOME/orca-plugin-update/problems`,
   `%LOCALAPPDATA%\orca-plugin-update\problems.txt`). The update's exit code is kept. This covers
   the load-time breaks, where no plugin code runs, so the self-check cannot report them. Tests:
   `test/update-runner.test.mjs` (Linux script, fake CLI); the PowerShell runner is untested here.
7. **Panel smoke test with `plugin shot`** after an Orca update: optional and manual. Too heavy
   for CI (needs the GUI app and approval).

## 4. Handling

- **Degrade, don't crash.** Optional Orca features (agent status, project selection, Follow
  workspace) turn off when `host.has` says no. The graph, tree and notes need only
  `plugin.request`, `storage` and the worker core, so they keep working.
- **Say it in the panel.** Degraded: a footer notice naming what is missing. Broken frame: the
  message box says "TRAM Kit does not fit this Orca version", lists what is missing, and points to
  `orca plugin update` and `orca plugin logs local.tram-kit`. Broken worker: logged as `compat
  BROKEN`, and the panel notice says "not compatible (see plugin logs)".
- **Pinning.** No pin on the Orca side (no upper bound). On TRAM's side, a machine can stay on a
  known-good TRAM by installing from a tag ref (pinned, never moves), or, once in a catalog, by
  using Orca's rollback. We do not recommend holding Orca back: it auto-updates almost daily and
  carries security fixes. Mention it only as a last resort in the issue template.
- **Fast patch release.** When the watch opens `orca-breaking`:
  1. Read the diff in the issue. Ignore the release prose.
  2. Once the local Orca has the version: `node tools/ci/orca-types.mjs update`,
     `orca-ide plugin validate .`, `orca-ide plugin test .`, `tsc -p .`.
  3. Fix with feature detection (`host.has`, or `orca.api.minor` when the change is a payload
     change), so one TRAM version runs on both Orcas.
  4. Patch bump, then `node tools/release.mjs` (the user's go-ahead is needed to push and tag).
     Machines pick it up within an hour.
  5. Raise `engines.orca` only when the old path is dropped.
- **Approval.** A fix must not grow capabilities. If it has to, it is no longer a patch: an update
  that grows access stops at `approval_required` and the old version keeps running (README).

## 5. Recommended default plan

1. Merge the prototype (after review): worker self-check, panel guard and notice, upstream typings
   diff and the daily watch workflow, on top of `ci-tsc`.
2. Make the watch the trigger for the step 4 routine. Today's manual check (release notes, then
   plugin PRs, then validate and shot) becomes "issue opened, then run the routine".
3. *Done.* The machine-side status check in `tools/updates` (step 6), so load-time breaks notify
   the user even with no CI.
4. *Done.* `engines.orca` stays an honest floor: `test/engines-floor.test.ts` checks that it is a
   plain `>=x.y.z` and at least the Orca release of every manifest feature TRAM uses and every
   literal `host.call('…')` in `src/` and `panel/` (a new call without a recorded floor fails).
   The floors come from `plugin validate` on a scratch copy with a lowered `engines.orca`:
   `agents.list` and `workspace.readContext` ≤ 1.4.246, `workspace.list` 1.4.247, status bar
   items 1.4.248 (`workspace:write`, 1.4.248, was dropped after 0.7.0 and the test now refuses it),
   `editor.readTypography` 1.4.257, `project.list` 1.4.259, panel icon object 1.4.274,
   `whenHidden` 1.4.291 (the binding one today). Running TRAM on a real older Orca build was not
   done: Orca's own floor errors and warnings stand in for it. To try one by hand, run a
   downloaded older AppImage with its own `HOME`/`XDG_CONFIG_HOME`, never the everyday profile.
5. Later, maybe: a CI job that downloads `orca-server-linux-x64.tar.gz` from the release and runs
   `plugin validate` and `plugin test` headless. Not yet verified that the server bundle ships the
   CLI's plugin commands (open question 1).

## 6. Open questions

1. Can the headless `orca-server` tarball run `plugin validate` and `plugin test` on CI? If so,
   step 5 replaces most of the manual routine.
2. What Orca does with `pluginApi: 1` once a host API 2 exists (refuse, or a compatibility shim)
   is not documented. The self-check flags it either way.
3. Whether the Orca updater waits after the GitHub release (the watch's head start) has not been
   measured.
4. Payload shape changes inside a method that keeps its name show up in the typings diff only when
   the generated type changes. Runtime parsing stays null-tolerant.

## 7. What shipped (0.6.5)

| File | What |
| --- | --- |
| `src/worker/compat.ts`, `src/worker/compat.test.ts` | Self-check, log line, `tram.compat` handler (wired in `index.ts`) |
| `src/worker/orca-context.ts` | `has()` guard: a missing host method turns its feature off, and the method is not called |
| `src/protocol.ts` | `CompatReport`, `tram.compat` request |
| `panel/tram/compat.js`, `test/panel-compat.test.ts`, `panel/tram/main.js`, `panel/tram/ui.js` | Frame guard, broken message, footer notice |
| `dev/mock-orca.js` | `window.__compat` lets the harness play an Orca that lacks something |
| `tools/ci/orca-upstream.mjs`, `test/orca-upstream.test.mjs` | Release typings diff without Orca |
| `.github/workflows/orca-watch.yml` | Daily watch and an issue per Orca version |

After 0.6.7: `tools/updates/linux/orca-plugin-update.sh`, `tools/updates/windows/update-plugins.ps1`
(plugin status check, step 6), `test/update-runner.test.mjs`, `test/engines-floor.test.ts`.
