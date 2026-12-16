# Contributing

Issues and pull requests are welcome.

- **Open an issue first** for anything larger than a small fix.
- **Synthetic data only.** Fixtures come from `tools/make-fixture.mjs`. The browser harness can load
  your own export, but never commit it, and never attach screenshots or logs of a real vault.
- **Data comes from `tm export graph` only** (contract: [docs/graph-contract.md](docs/graph-contract.md)).
  A field the panel needs goes into TaskMem's export first.
- **Size rules:** file ≤ 400 lines, function ≤ 50 lines.
- Changes to `execution`, `capabilities`, panels, commands or shortcuts make every user approve the
  plugin again: explain why in the pull request.

By contributing you agree that your contribution is licensed under the [MIT License](LICENSE).

## Develop

```sh
node build/deps.mjs install   # build tooling, once per lockfile
orca plugin validate .
orca plugin test .
node build/deps.mjs tsc -p .  # type check
orca plugin dev watch .       # loads this folder into Orca; Ctrl-C unloads it
```

On Linux use `orca-ide` instead of `orca`. Run all four checks before a pull request, and for panel
changes check the browser harness in light and dark with no console errors.

| Path | What |
| --- | --- |
| `src/worker/` | The worker: config, export, notes, vault watch, Orca context, status bar, theme import |
| `panel/tram/` | The panel: plain ES modules, no build step |
| `src/protocol.ts`, `src/contract.ts` | Panel ↔ worker requests; the export contract |
| `test/` | Tests, fake `tm`, synthetic fixtures |
| `dev/mock-orca.js`, `tools/serve-harness.mjs` | Browser harness without Orca |
| `tools/release.mjs`, `tools/updates/` | Release tagging; scheduled plugin updates |

**Browser harness.** `node tools/serve-harness.mjs` serves the panel with a stand-in Orca on
127.0.0.1, using the synthetic fixture. `--data <export.json>` and `--vault <dir>` load your own
export and notes (local only). Query parameters (`?theme=light`, `?setup=none`, `?split=route`, …)
and console helpers are listed at the top of `dev/mock-orca.js`.

**Build tooling lives outside the plugin folder.** Orca counts every file in the plugin folder
(at most 2,000 files and 50 MiB), so `node build/deps.mjs install` runs `npm ci` in
`~/.cache/tram-kit/build-deps/<lockfile hash>` (`TRAM_BUILD_DEPS=<dir>` picks another folder).
A leftover `build/node_modules` makes `orca plugin inspect` fail: move it out.

**Graph libraries.** Panels cannot import npm packages, so sigma, graphology and the icons are
bundled into the committed `panel/vendor/` by `node build/build.mjs`. The build fails on `eval` or
`new Function`. Package list and advisories: [docs/dependencies.md](docs/dependencies.md).

**CI** has no Orca, so `tsc` uses pinned Orca typings in `tools/ci/orca-types`. After an Orca
update, run `node tools/ci/orca-types.mjs update` and commit the result.

**README images** live on the `readme-media` branch, not in this tree, because Orca ships every file
in the plugin folder. They come only from the harness with the synthetic demo vault.

## Release

1. Bump `version` in `orca-plugin.json`, commit, push `main`.
2. `node tools/release.mjs --dry-run`, then `node tools/release.mjs`. It checks the tree, branch and
   version, runs validate, tests, typings and `tsc`, then pushes the annotated tag `v<version>`.
3. Publish the release page (`gh release create vX.Y.Z --verify-tag --notes-file …`). The
   *Theme assets* workflow attaches the theme zips.
