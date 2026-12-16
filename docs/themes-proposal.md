# TRAM THEMES: design (approved 2026-12-11, built in 0.6.0)

Phase P proposal for TRAM Kit 0.5.4, approved by the user with one change (§2: themes come as a
.zip package chosen in the plugin's settings) and the defaults in §6. Updated to match what B1
built in 0.6.0; the Christmas art (§5) is B2.

## 1. How nodes are drawn today (U1)

- **Graph.** The node style comes from `style.js`. `KINDS` (l.6) gives shape, Lucide glyph and size per kind. `glyph()` (l.62) swaps the task icon for done tasks and subtasks. `iconFor()` (l.76) turns a glyph into a data URL and rewrites the viewBox for triangles (the "viewBox hack", l.72). In `view.js`, sigma 4 draws two layers per node: `layerFill` (the shape, coloured `theme[colorKey(node)]`) and `@sigma/node-image` `layerImage` in `drawingMode:'color'`. That mode tints the glyph with one `theme.glyph` colour (l.129-140). All icon URLs are put into one `TextureManager` before the first frame, rasterised at 128 px (l.23-37; this pre-load fixes the ANGLE feedback-loop bug). `refreshGlyphs` (l.298) swaps an icon when an agent's stage changes.
- **Colours.** `themes.js resolveTheme()` sets 14 keys per light/dark mode. Neutrals are mixed from Orca's `--orca-*` colours. Custom colour themes already exist: `ThemeStore` keeps them in plugin storage under the key `themes`, and `theme-editor.js` edits them.
- **Edges.** `edgeLook()` sets the colour and width for 6 link kinds. Only `pathLine` is used, but sigma 4.0.6 also has `layerDashed` (dash and gap colours) and curved paths, which are just not bundled yet.
- **Tree, legend, filter, note chip.** These use `ui.js icon()`, which puts trusted `UI_ICONS` into the page as inline SVG through `innerHTML` (l.33). Icons are chosen by filter type (`TYPES`), not by kind or state. The legend (`legend.js typeItem`) draws a CSS shape plus that inline icon. The pulse (`pulse.js`) is a 2D-canvas ring in the node's colour.

**The seam (as built).** `art.js` is pure: `ThemeArt.graphUrl(node)` / `imageUrl(node)` give a data URL, looking for art in this order: theme `kind.state` → theme `kind` → for `subtask`/`sub` the same for `task`/`session` → none (the built-in Lucide glyph stays). Full-art nodes are drawn on their own sharp square shape (`artbox`), so the drawing is not clipped to the kind's shape. `@tokens` in the drawing become the current mode's hex colours.

The graph keeps the built-in glyph layer exactly as before (`drawingMode:'color'`, one tint) and gets a second image layer, `art` (`drawingMode:'image'`, full colour, padding 0, the same texture atlas). A node with theme art clears its built-in glyph and shows the art; without a theme nothing changes. This replaced the planned switch of the one layer to `'image'`, because colour mode premultiplies the glyph's edge pixels and the switch could not stay pixel-identical; with two layers the default theme is identical to 0.5.4 (harness shots, light and dark, 360 and 500 px: 0 differing pixels). Glyph-mode art gets the built-in glyph's room (the 0.22 padding and the triangle offset are folded into its viewBox); `"mode":"full"` art fills the node and the shape fill turns transparent (sigma still uses the shape for clicks). Dimmed nodes keep the plain look.

The tree, note chip, legend and filter headers show theme art as `<img src=dataURL>`, never through `innerHTML`; glyph-mode art sits on a small shape chip in the node's colour.

Edges: a `layerDashed` layer (now bundled) runs over the plain line; only themes set `dash`/`gap` (px) and `gapColor` (an open gap is painted in the background colour, so the plain line under it does not show). The plain layer keeps the edge's own colour: feeding it an attribute colour rounded differently from 0.5.4. The pulse takes `ring` (today's) or `sparkle` (five four-point stars circling the node, still under reduced motion).

## 2. Where themes come from (U2), as decided

| Source | Status |
|---|---|
| **Theme package**: a `.zip` with `theme.json` and the SVG files it names, added with the theme drawer's **Add theme…** file picker (0.6.0: the `themePackage` setting) | **built** (user decision): the only route for external themes |
| **Bundled** (`panel/themes/`) | for the Christmas theme (B2) |
| Themes folder, paste import | dropped in favour of the package |
| TaskMem vault folder | no (AGENTS.md: data comes only from `tm export graph`) |
| A separate Orca plugin | no (Orca refuses unknown `contributes` keys; `plugin.request` reaches only the plugin's own worker) |

**v2 (TRAM THEMES v2): file picker, no path setting.** The user asked for a file browser instead of a typed path. Orca still has no file-open host API, but an html panel's `<input type="file">` opens the system file picker (the plugin frame's session blocks permissions, downloads and popups, not file choosers). The panel reads the chosen `.zip` and sends it to the worker in base64 parts (`tram.themeAdd`, 256 KiB each, since a plugin request carries about 1 MiB); the worker (`theme-upload.ts`) joins them and imports with the same checks and caps. The `themePackage` setting is gone: a path left in it is imported once at start and cleared. No new capability, command, execution or panel.

**Why a string setting (0.6.0).** Orca's `contributes.settings` has only `string`, `number`, `integer` and `boolean` types (no file picker, no button), panels have no file-open API (only `files.saveAs`), and the worker is plain Node with `node:fs`. So the cleanest route needs no new command, capability, execution profile or panel: one string setting, **Theme package (.zip)** (`themePackage`), holding an absolute path (`~/` allowed).

**Install flow.**
1. Put the path of the `.zip` in Settings → Plugins → TRAM Kit → Theme package.
2. The worker hears the change (`settings.onDidChange`, key `themePackage`), reads the zip, inlines each referenced SVG's text into theme.json, and stores the result in plugin storage (`themes.imported`, at most 16 themes, replaced by `id`). At start it imports again only when the file's size or mtime changed.
3. The worker writes one log line (`theme package x.zip: imported tiny …` or `… refused, current theme kept (reason)`), stores the outcome (`themes.importStatus`) and posts `tram.themes` to the panel.
4. The theme drawer lists imported themes with name, version and file name; pick one to use it, the bin removes it (`tram.themeRemove`), the refresh button imports the file again after you edit it (`tram.themeImport`). The last import's outcome and every entry the panel's checks dropped are shown there. "Follow Orca" stays and is the fallback; "New theme" copies an imported theme's colours (not its art) into a custom theme.

## 3. Format: `tram.theme/1`

Package layout: `theme.json` at the top of the zip (or inside its one top folder) and `.svg` files. Other files are ignored with a warning.

```json
{ "format": "tram.theme/1", "id": "christmas", "name": "Christmas", "version": "1.0.0", "author": "…",
  "colors": { "dark": { "done": "#f43f5e", "blocked": "#7dd3fc" }, "light": { "done": "#be123c" } },
  "art": { "mode": "full",
    "nodes": {
      "task":    { "file": "task.svg", "states": { "done": { "file": "task-done.svg" }, "canceled": { "file": "coal.svg" } } },
      "session": { "file": "santa.svg", "states": { "new": { "file": "santa-asleep.svg" } } },
      "fact":    { "svg": "<svg viewBox='0 0 24 24'>…</svg>" } } },
  "edges": { "work": { "color": "@agent", "width": 2.2, "dash": 3, "gap": 3, "gapColor": "#ffffff" } },
  "marks": { "working": { "style": "sparkle", "color": "@defined" }, "snow": { "color": "#ffffff", "density": 0.5 } },
  "label": { "color": "@ink" },
  "nodeSize": 1.1 }
```

- `id`: 1–40 of `a-z 0-9 -`; `name` ≤ 60 characters; `version` like `1.0.0`. These and `format` are required; anything else is optional.
- `colors.dark|light`: hex for `new defined progress blocked done canceled archived memory summary structure agent link`. `background` and `text` are refused with a warning (Orca's stay).
- `art.mode`: `glyph` (default; the drawing sits inside the node's shape, like the built-in icon) or `full` (the drawing is the node). Art keys are the 12 node kinds (`realm core trunk branch fact summary tsummary project wave task session sub`) plus `subtask`; states are the 7 stages. Each entry has `file` (an .svg in the zip) or inline `svg`.
- Inside the SVG (and in edge, mark and label colours) `@state`, `@<palette key>`, `@ink` (Orca's text) and `@paper` (Orca's background) become hex for the current mode, so one drawing covers every state.
- `edges.<kind>` (`work tree dependencies supersedes agent link`): `color`, `width` 0.3–4, `dash` and `gap` 0–20 px, `gapColor`.
- `marks.working.style`: `ring` or `sparkle`, with an optional `color`. `marks.snow`: snowfall the person can switch on in the drawer (off by default, never with reduced motion).
- `label.color`, `nodeSize` 0.5–2. No fonts, no background.

## 4. Safety and robustness (U3)

- **Sanitise.** Use a strict, pure tokenizer (testable in Node) and re-serialise only what it keeps.
  - Elements allowed: `svg g path circle ellipse rect line polyline polygon defs linearGradient radialGradient stop`.
  - Attributes allowed: geometry, `fill`/`stroke`/`*-opacity`/`stroke-*`, `fill-rule`, `transform`, `id`, gradient and `offset`/`stop-color`.
  - Rejected: `script`, `foreignObject`, `image`, `use`, `style`, `animate`/`set`, `filter`, any `on*` attribute, any `href`, and `url(` except `url(#id)`. Colours must be hex or `@token`.
  - Defence in depth: theme SVG is only ever shown as an image (texture or `<img>`), where scripts and external fetches do not run.
- **The zip** is read in the worker with a small central-directory reader on `node:zlib` (`src/worker/zip.ts`, no dependency). Refused: paths with `..`, `.`, a leading `/`, a drive letter, backslashes or NUL; symlinks; encrypted entries; nested archives (by name or by content); ZIP64 and multi-disk archives; compression other than stored/deflate; duplicate names. Caps: the zip ≤ 1 MiB, all entries together ≤ 2 MiB uncompressed (declared, and inflation is capped at each entry's declared size), ≤ 200 entries, ≤ 100:1 compression per entry; CRC checked. Only `theme.json` and `.svg` entries are inflated.
- **Limits.** theme.json ≤ 256 KiB. Each SVG ≤ 8 KiB, ≤ 150 elements, nesting ≤ 16. ≤ 120 drawings (the 13 kinds × 8 entries is 104). viewBox width and height between 8 and 64. ≤ 16 imported themes.
- **Versions.** `format` with an unknown major version means the theme is refused. Unknown keys within v1 give a warning and are ignored.
- **Fallback and logging.** A broken entry falls back to its default (the kind's drawing, then the built-in glyph). A refused package is not stored and the current theme stays; a stored package the panel refuses cannot be picked, and a picked one that disappears falls back to Follow Orca. The worker logs one line per import; the panel logs one line per package version with what it dropped (e.g. `theme christmas: 1 problem(s): art.nodes.task.states.done dropped (foreignObject)`). Both show in the drawer.
- **Sanitiser details.** Unknown harmless attributes (`class`, `data-*`) are dropped with a warning; anything that could script, link or style (`on*`, `*href*`, `style`, namespaced attributes, `url(` other than `url(#id)`, `javascript:`, `<`, `\`) and any element outside the subset refuses the drawing. Unknown `@tokens` refuse it too.
- **Rendering cost.** Each variant is one 128×128 tile. 120 variants ≈ 2 M px, inside one 4096² atlas (the default `maxTextureSize`). All variants are registered before the first draw, as today. A light/dark switch re-tokenises the art; the new drawings are added to the same atlas (registered before they are shown; until then the built-in look stays), so each mode and theme used in a session adds at most 104 tiles of the atlas's 1024. The tree keeps the data URLs as cached strings, so up to 3000 `<img>` rows share decodes.
- **Crispness.** After a fit, node radius is capped at 16 px (`fit.js MAX_FIT_PX`). Facts and tasks then land at about 8–13 px across, the tree draws icons at 16 px, and the live vault is smaller still.
  - At 12 px, one viewBox unit is half a pixel. Rules: strokes ≥ 2 units, features ≥ 3 units, at most 3 fills plus an outline, a distinct silhouette per kind, and state shown by colour or a large shape change.
  - Below about 8 px only the colour and the silhouette are readable.

## 5. Christmas theme mapping

| Node / state | Idea (alternative) | Legible at 12 px? |
|---|---|---|
| Realm | Snow globe (North Pole signpost) | yes: circle on a base |
| Memory core | Christmas tree with star (Nice-List book) | yes: green triangle stack |
| Trunk | Yule log (tree stump with rings) | yes: brown log; skip the bark detail |
| Branch | Fir sprig with holly berries (candy cane) | so-so: use 3 needles, not 9 |
| Fact | Bauble in the memory colour; superseded = cracked bauble (dusty bauble) | yes; crack as one bold zigzag |
| Summary / wave summary | Christmas card / Santa's list scroll | card yes; list lines merge, so draw 2 |
| Project | Santa's sleigh (workshop house) | sleigh needs a side view and a bold runner |
| Wave | Gift sack (reindeer) | yes: sack plus a tie |
| Task new / defined | Open empty box / open box with tissue paper sticking out | yes (lid tilted) |
| Task progress / blocked | Box being wrapped, paper half on (box frozen in an ice cube / snowman sitting on it) | wrap: use a diagonal colour split; ice = blue frame |
| Task done | Packed gift with ribbon and bow | yes: the cross ribbon carries it |
| Task canceled / archived | Lump of coal (naughty list) / grey flattened gift with a tag (in the attic) | coal yes; drop the tag at 12 px |
| Subtask (same states) | Smaller boxes (stocking: empty → stuffed) | boxes better at 8 px |
| Agent (Santa): idle / on task / waiting / ended | Santa face (hat, beard) asleep "Z" / with sack / with pocket watch / hat on a hook | face yes; "Z", watch and sack only at ≥ 14 px, so use colour below |
| Sub-agent (elf): same four | Pointy green hat and ears; cocoa mug / hammer / hand raised / hat on a peg | hat silhouette yes; props only at ≥ 14 px |
| Working pulse | Twinkling sparkle ring (sleigh-bell jingle ring; snowfall) | a still ring under reduced motion |
| Edges | Hierarchy = gold tinsel. Agent→task = candy cane (red dash, white gap). Depends on = red ribbon, thin dashes. Supersedes = icy-blue dots. Agent link = brown reins. Other = fairy lights (warm yellow dots) | dashes need width ≥ 1.5 px |

**Palette (hex, dark / light; all ≥ 3:1 on Orca's #1e1e1e / #ffffff, checked):** new = frost `#cfe3f2`/`#4b6a86`, defined = gold `#f5c542`/`#a16207`, progress = holly `#4ade80`/`#15803d`, blocked = ice `#7dd3fc`/`#0369a1`, done = gift red `#f43f5e`/`#be123c`, memory = bauble `#fb7185`/`#b91c1c`, summary = candle `#fcd34d`/`#92400e`, agent = Santa red `#ef4444`/`#b91c1c`.

Alternative: done = holly green and blocked = red, which keeps the usual meaning of red.

## 6. Decisions (user, 2026-12-11)

1. Sources: a theme package (.zip) chosen in a plugin setting, imported by the plugin (§2). Adding the `contributes.settings` entry was approved.
2. Full-art mode: allowed.
3. Red = done or red = blocked: open for B2 (the palette above is the proposal).
4. Background: Orca's stays; a theme may not set it in v1.
5. Snowfall: supported as an optional theme mark, off by default, never with reduced motion.
6. Themes apply only when picked (no date switch).
7. Subtasks: open for B2.
8. A theme may set a node-size factor and the label colour; no fonts.

## 7. Build split

- **P (probe and proposal).** This document. Done once you approve it.
- **B1 (format, loader and seam): built in 0.6.0.** B1a: `theme-format.js`, `svg-sanitize.js`, `art.js`, `theme-packages.js`, the worker's `zip.ts` and `theme-import.ts`, the `themePackage` setting, the drawer's Imported list. B1b: the `art` image layer and full-art mode, `layerDashed` edges, `<img>` art in tree, note chip, legend and filter, the `sparkle` pulse, `snow.js`. Tests: `test/themes.test.ts`, `src/worker/theme-import.test.ts` with the 3-drawing theme in `test/fixtures/themes/tiny`.
- **B2 (Christmas art).** `panel/themes/christmas.json` with every row of §5, legible at 12 px.
- **B3 (AI how-to).** `docs/themes.md` (format, tokens, limits, the 12 px rules, a worked example, how to check), plus a short skill-style checklist.
- **V (verify).** Harness light and dark at 360 and 500 px, Orca, invalid-theme fallback, `orca plugin validate`/`test`, `tsc`, and following the how-to from scratch.
