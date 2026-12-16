---
name: tram-theme
description: Make, check and import a custom TRAM theme package (tram.theme/1) for the TRAM Kit Orca plugin - node drawings per kind and state as hand-written SVG, colours per mode, edge dashes, sparkle and snowfall marks - and read the drawer's and log's dropped or refused messages. Use when asked to create, change, fix or install a TRAM theme or theme package (.zip).
---

# TRAM theme: checklist

The full guide is [docs/themes.md](../../themes.md) in the TRAM Kit repo; read it once first. Work in
the TRAM Kit repo root (`node build/deps.mjs install` once). Keep the theme folder outside the repo unless
the person wants it bundled under `themes/<id>/`.

1. **Plan.** Pick an `id` (a-z, 0-9, -), `art.mode` (`full`: the drawing is the node; `glyph`: it sits
   in the built-in shape; the safer choice), and which kinds get art (§2 of the guide). `subtask`
   falls back to `task`'s art and `sub` to `session`'s; give them their own entry only to make them
   look different. One drawing per kind with `@state` covers every
   state; add per-state drawings only for a large shape change (done, canceled, blocked).
2. **Write `theme.json`** from §3: head (`format` `tram.theme/1`, `id`, `name`, `version` 1.0.0),
   then only the keys you need. Colours are hex in `colors.dark` / `colors.light`; tokens (`@state`,
   `@ink`, `@paper`, palette names) go in SVG paint, edges, marks and label.
3. **Draw each SVG by hand**: root `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">`,
   only `g path circle ellipse rect line polyline polygon` (+ gradients), no `style`, `class`, `text`,
   `title`, namespaced attributes or links. 12 px rules: strokes ≥ 2, features ≥ 3, ≤ 3 fills + an
   `@ink` outline, a distinct silhouette per kind, state by colour or a big shape change. Full mode:
   fill with `@state`; the whole 24 × 24 box shows, unclipped, for every kind (agents too), with
   about 1 unit of margin; glyph mode: draw in `@paper`, never `@state`.
4. **Check**: `node tools/check-theme.mjs <folder>`. Fix everything under "dropped or ignored" until it
   says `drawer: nothing dropped or ignored` (exit 0); check the `kept:` line lists your colours,
   edges and marks; read the grid to see which kind and state still uses the built-in look; fix the
   hints you can (contrast < 3:1 and thin dashed lines are hints, not errors).
5. **Build**: `node tools/build-theme-zip.mjs <folder> --out <id>.zip` (fails on any problem).
6. **Look**: `node tools/check-theme.mjs <id>.zip --seed <seed.js>`, `node tools/serve-harness.mjs
   --port 0`, open the URL (dark, then `?theme=light`), paste the seed into the console. Check the
   graph, tree and legend at narrow and wide widths, and the console for errors.
7. **Import in Orca** (only if the person asks): palette button → **Add theme…** → choose the zip in
   the file picker (the person does this; an agent cannot click a native dialog) → pick it under Imported. Read the drawer's status line and
   its "entries dropped or ignored" list, and `orca plugin logs <key>` (`orca-ide` on Linux).
8. **Iterate**: bump `version`, rebuild, add it again (same `id` replaces the old one).
9. **Report**: the zip path, the check output (clean or what remains), and what you looked at in
   which mode and width.
