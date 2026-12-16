# Agent notes for TRAM Kit

Read [README.md](README.md) and [docs/graph-contract.md](docs/graph-contract.md) first. The Orca
plugin authoring guide: `orca-ide skills get orca-plugin-authoring` (on Linux use `orca-ide`, never
bare `orca`, which can start the GNOME screen reader).

## Rules

- **Data comes from `tm export graph` only** (plus `tm task brief <id>`, read-only, for Copy brief:
  `src/worker/brief.ts`). Never parse vault frontmatter in the plugin, never write to the vault,
  never call the TaskMem MCP server from the plugin. A field the plugin needs goes into the contract
  (TaskMem side) first.
- **No real vault data in the repo.** Tests and fixtures are synthetic (`tools/make-fixture.mjs`).
  The browser harness takes your own export as an argument; do not commit it or screenshots of it.
- **Size rules** (same as TaskMem): file ≤ 400 lines, function ≤ 50 lines, keep complexity low.
- **Ask the user before** changing `execution`, `capabilities`, `contributes.panels`, adding
  commands or shortcuts (each needs a new approval in Orca), tagging a release, or pushing.
- `listing/` holds the catalog icon, cover and screenshots named in `orca-plugin.json`. They ship
  with every install and are hashed, so keep them few and small (1600×1000 lossless WebP, synthetic
  demo vault only, looked at before committing). README images live on the `readme-media` branch.
- Panels cannot import npm packages: add libraries to `build/src/graph-libs.ts` and rebuild;
  the bundle must stay free of `eval` / `new Function` (the build checks).
- sigma 4: keep display state (filters, focus) in the view's Sets read by style functions; bulk
  graph attribute updates throw on edges sigma has not indexed yet.

## Releasing

Bump `version` in `orca-plugin.json` → commit → push `main` → `node tools/release.mjs`
(`--dry-run` first). It refuses a dirty tree, another branch, `main` not equal to `origin/main`,
a version already tagged or not above the newest `vX.Y.Z` tag, and failing validate/test/tsc or
stale pinned Orca typings (`node tools/ci/orca-types.mjs update`, commit `tools/ci/orca-types`); then
it pushes only the annotated tag `v<version>`. Machines update from tags (README "Updates", CONTRIBUTING "Release"). Tagging and pushing still need the user's go-ahead.

## Theme packages

Writing or fixing a theme (`tram.theme/1` .zip): follow [docs/themes.md](docs/themes.md) and its
checklist [docs/skills/tram-theme/SKILL.md](docs/skills/tram-theme/SKILL.md); check with
`node tools/check-theme.mjs <folder|zip>`.

## Before you finish

`orca plugin validate .`, `orca plugin test .`, `tsc -p .`, and for panel changes the browser
harness (light and dark) with no console errors. The panel is plain JS: keep pure logic (stages,
filter, tree model, themes) free of DOM so `test/graph.test.ts` can run it in Node.
