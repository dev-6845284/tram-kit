# Contributing

Thanks for helping. Issues and pull requests are welcome.

- **Open an issue first** for anything larger than a small fix, so we can agree on the shape.
- **Synthetic data only.** Fixtures come from `tools/make-fixture.mjs`; the browser harness can
  load your own export, but never commit it, and never attach screenshots or logs of a real vault.
- **Checks before a pull request:** `orca plugin validate .`, `orca plugin test .`,
  `node build/deps.mjs tsc -p .` (after `node build/deps.mjs install`), and for panel changes the browser
  harness in light and dark with no console errors. Size rules: file ≤ 400 lines, function ≤ 50 lines.
- **Data comes from `tm export graph` only** (contract: [docs/graph-contract.md](docs/graph-contract.md)).
  A field the panel needs goes into TaskMem's export first.
- Changes to `execution`, `capabilities`, panels, commands or shortcuts make every user approve the
  plugin again: explain why in the pull request.

By contributing you agree that your contribution is licensed under the [MIT License](LICENSE).
