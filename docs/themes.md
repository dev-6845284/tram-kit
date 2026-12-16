# Writing a TRAM theme (`tram.theme/1`)

A guide for an AI agent (and readable by a person) that makes a custom theme for the TRAM panel in
TRAM Kit ≥ 0.6.0. Follow it top to bottom; the short version is the checklist in
[skills/tram-theme/SKILL.md](skills/tram-theme/SKILL.md). The design and its reasons are in
[themes-proposal.md](themes-proposal.md); the full worked theme is [`themes/christmas/`](../themes/christmas).

## 1. What a theme is

A **theme package** is a `.zip` holding one `theme.json` and the `.svg` drawings it names. The
person adds it with **Add theme…** in the panel's theme drawer (the palette button in the TRAM
toolbar), which opens the system file picker; the plugin imports it next to the themes already
added (up to 16; the bin removes one) and it is picked like any other theme. (TRAM Kit 0.6.0 had a
`themePackage` path setting instead; a path left there is imported once at start and cleared.)

| A theme can change | A theme cannot change |
|---|---|
| The drawing of each node kind, per state (graph, tree, legend, filter, note chip) | Orca's background and text colour (`background`, `text` are refused with a warning) |
| The state, memory, structure, agent and link colours, separately for dark and light mode | Fonts, CSS, layout, the tree's rows, the click area of a node (the kind's shape; in `full` mode the drawing's square) |
| Each edge kind's colour, width and dashes | Anything per single node (art is per kind × state only) |
| The mark of a working agent (`ring` or `sparkle`) and its colour; an optional snowfall | Scripts, animation, raster images, text, links, filters (the sanitiser refuses them) |
| The graph label colour and one node-size factor (0.5–2) | Edge shapes (lines stay straight), the legend's words |

Everything is optional except the head (`format`, `id`, `name`, `version`). What a theme leaves out
keeps the built-in look ("Follow Orca").

## 2. Nodes: kinds and states

Art is looked up as **kind + state → kind → built-in glyph**. So one drawing per kind is enough;
add per-state drawings where the state should change the shape.

| Art key | What it is | Built-in shape | States it can be in |
|---|---|---|---|
| `realm` | a memory realm (top of the memory tree) | circle | defined, archived |
| `core` | memory core | circle | defined, archived |
| `trunk` | memory trunk | circle | defined, archived |
| `branch` | memory branch | circle | defined, archived |
| `fact` | a memory fact | circle | defined (active), canceled (superseded), archived |
| `summary` | a memory summary | circle | defined, canceled, archived |
| `tsummary` | a wave summary | diamond | defined, canceled, archived |
| `project` | a project | diamond | new, defined, progress, done, archived (from its tasks) |
| `wave` | a wave of tasks | diamond | new, defined, progress, done, archived (from its tasks) |
| `task` | a task | square | all seven |
| `session` | an agent (main session) | triangle | new (idle), progress (on a task), blocked (waiting for the person), done (ended), archived |
| `sub` | a sub-agent | triangle | same as `session` |
| `subtask` | a task under another task (drawn smaller) | square | all seven |

**Fallback between kinds.** `subtask` uses `task`'s art and `sub` uses `session`'s when they have
none of their own, so the full order is: kind + state → kind → (for `subtask` and `sub`) the
borrowed kind + state → borrowed kind → built-in glyph. A borrowed drawing still takes the node's
own `@state` colour (a subtask is also drawn smaller). Give `subtask` or `sub` an entry only when it
should look different; nothing borrows the other way (`task` never uses `subtask`'s art).

The seven **states** (`STAGES` in `panel/tram/style.js`):

| State | Meaning on a task | On an agent | On memory |
|---|---|---|---|
| `new` | todo, no scope yet | idle | – |
| `defined` | todo with a scope (size) | – | active |
| `progress` | an agent works on it | working on a task | – |
| `blocked` | waits on an unfinished dependency | Orca says it waits for the person | – |
| `done` | done | ended | – |
| `canceled` | cancelled | – | superseded |
| `archived` | archived (hidden by default) | archived | archived |

## 3. `theme.json`, every key

```json
{
  "format": "tram.theme/1",
  "id": "garden",
  "name": "Garden",
  "version": "1.0.0",
  "author": "you",
  "description": "free text, not shown",
  "colors": {
    "dark":  { "new": "#cfe3f2", "done": "#4ade80" },
    "light": { "new": "#4b6a86", "done": "#15803d" }
  },
  "art": {
    "mode": "full",
    "nodes": {
      "task": { "file": "task.svg", "states": { "done": { "file": "task-done.svg" } } },
      "subtask": { "file": "task.svg", "states": { "done": { "file": "task-done.svg" } } },
      "fact": { "svg": "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'>…</svg>" }
    }
  },
  "edges": { "work": { "color": "@agent", "width": 2, "dash": 4, "gap": 3, "gapColor": "@paper" } },
  "marks": { "working": { "style": "sparkle", "color": "@defined" }, "snow": { "color": "#ffffff", "density": 0.5 } },
  "label": { "color": "@ink" },
  "nodeSize": 1.1
}
```

| Key | Rule | If wrong |
|---|---|---|
| `format` | `"tram.theme/1"` | refused (a newer major version is refused too) |
| `id` | 1–40 of `a-z 0-9 -`, starting with a letter or digit; importing the same id again replaces it | refused |
| `name` | 1–60 characters | refused |
| `version` | `1.2.3` (optionally `-beta.1`/`+x`) | refused at import |
| `author` | string, cut at 80 | – |
| `description` | string, not shown | – |
| `colors.dark`, `colors.light` | hex `#rgb` or `#rrggbb` (no tokens here) for `new defined progress blocked done canceled archived memory summary structure agent link` | the key is ignored with a warning |
| `art.mode` | `"glyph"` (default) or `"full"`, see §4 | warning, `glyph` used |
| `art.nodes.<key>` | `<key>` from §2; `{ "file": "x.svg" }` or `{ "svg": "<svg…>" }`, plus optional `"states": { "<state>": { "file" or "svg" } }` | the entry is dropped with a warning |
| `edges.<kind>` | `color`, `gapColor` (hex or `@token`), `width` 0.3–4, `dash` 0–20, `gap` 0–20 (px) | the bad value is ignored with a warning |
| `marks.working` | `style` `"ring"` or `"sparkle"`, optional `color` (default: the node's colour) | warning; a bad style gives `ring`, a bad colour the default |
| `marks.snow` | `{ "color", "density" 0–1 }`: adds a **Snowfall** switch to the drawer (off by default, never with reduced motion) | – |
| `label.color` | hex or `@token`: graph labels | warning |
| `nodeSize` | 0.5–2, multiplies every node | warning, 1 used |

Unknown keys anywhere give a warning and are ignored. `file` paths are relative to `theme.json`'s
folder in the zip and must end in `.svg`.

**What the colour keys colour.** The node colour (`@state`) of a task, wave, project or agent is
its state's colour; of an active fact `memory`, of a summary `summary`, of realm/core/trunk/branch
`structure`; anything canceled or archived takes `canceled` / `archived`. `agent` colours the
agent→task line, `link` other links. Keep each colour at ≥ 3:1 contrast against Orca's
background (`#1e1e1e` dark, `#ffffff` light): the import does not enforce it, `check-theme.mjs`
hints at it.

**Edge kinds.** `work` an agent on its task · `tree` hierarchy (parent → child) · `dependencies`
depends on · `supersedes` a fact replaced by another · `agent` an agent to its realm or main agent
· `link` any other link. Built-in widths are 0.6–2.2; `dash` and `gap` draw a dashed line over the
plain one, and an open gap shows `gapColor` (default: the background). Dashes need `width` ≥ 1.5 to
be seen; set `width` with them (only `work` is that wide by default). The import does not enforce
it, `check-theme.mjs` hints at it.

**Tokens.** In SVG paint attributes (`fill`, `stroke`, `stop-color`) and in edge, mark and label
colours, these become the current mode's hex colour:

| Token | Becomes |
|---|---|
| `@state` | the node's own colour (above): one drawing then shows every state |
| `@new` … `@archived`, `@memory`, `@summary`, `@structure`, `@agent`, `@link` | that palette colour (the theme's, else the built-in) |
| `@ink` | Orca's text colour (dark ink on light, light ink on dark) |
| `@paper` | Orca's background colour |

An unknown `@token` refuses the drawing. Use `@ink` for outlines so they work in both modes.

## 4. Drawing the SVG

**Glyph or full.** Pick `glyph` for an icon set: the built-in shapes and state colours stay, so
the graph reads as before with your pictograms; it is the safer choice. Pick `full` for an
illustrated theme where the drawing replaces the shape (the Christmas theme).

- In `glyph` mode the drawing sits inside the kind's built-in shape, which is filled with
  `@state`, like the built-in icon: draw in `@paper` (the built-in glyph's colour) or other
  contrasting colours, never `@state` (it vanishes on the shape). Triangles (agents) draw it
  smaller and lower.
- In `full` mode the drawing *is* the node: the shape fill turns transparent and the drawing is
  stretched over the node's whole square, **unclipped**, whatever the kind's built-in shape (§2).
  With a `0 0 24 24` viewBox all of 0–24 × 0–24 shows, so an agent (built-in triangle) may use the
  full height and width; the click area becomes that square too. Leave the corners empty if the
  silhouette should read as round or pointed. The square is as wide as the built-in shape's outer
  size, so a full drawing looks a little larger than the built-in triangle or circle: keep about 1
  unit of margin. Draw the silhouette in `@state` with an `@ink` outline.
- Nodes without art keep the built-in look in both modes.

**Allowed SVG** (`panel/tram/svg-sanitize.js`):

- One root `<svg>` with `viewBox` 8–64 units wide and high (missing: `0 0 24 24`). Use a square
  `0 0 24 24`. `width`/`height` on the root are replaced.
- Elements: `svg g path circle ellipse rect line polyline polygon defs linearGradient
  radialGradient stop`. Anything else refuses the drawing, including `text`, `title`, `desc`,
  `metadata`, `style`, `use`, `image`, `clipPath`, `mask`, `pattern`, `filter`, `animate`,
  `foreignObject`, `script`.
- Attributes: geometry (`x y cx cy r rx ry width height x1 y1 x2 y2 d points fx fy fr offset`),
  `fill stroke stop-color` (hex `#rgb`/`#rrggbb`/`#rrggbbaa`, a plain colour name, `none`,
  `transparent`, a `@token`, or `url(#id)` for a gradient in the same drawing), `opacity
  fill-opacity stroke-opacity stop-opacity stroke-width stroke-miterlimit stroke-dashoffset
  stroke-dasharray fill-rule clip-rule stroke-linecap stroke-linejoin transform gradientTransform
  gradientUnits spreadMethod id viewBox xmlns version`.
- Refuses the drawing: any `on…` attribute, anything with `href`, `style`, any namespaced
  attribute (`xlink:…`, `inkscape:…`, `sodipodi:…`, `xmlns:…`), `url(` other than `url(#id)`,
  `javascript:`, `<`/`>`/`\` in a value, text between tags, DOCTYPE/CDATA, unclosed tags.
- Dropped with a warning (the drawing stays): other attributes (`class`, `data-*`, `font-size`,
  `currentColor` paint).
- `<?xml …?>` at the very start and comments are fine.

Editor exports (Inkscape, Figma, Illustrator) carry metadata, `style=` and namespaced attributes:
write the SVG by hand or strip it down to the elements above.

**Limits.** Each SVG ≤ 8 KiB, ≤ 150 elements, nesting ≤ 16; ≤ 120 drawings per theme; theme.json ≤
256 KiB (also counted with the drawings inlined); ≤ 16 imported themes.

**The 12 px rules.** After a fit a node is at most 32 px across and most tasks and facts land at
8–13 px; the tree draws art at 14 px (11 px on a chip in glyph mode). At 12 px one unit of a 24-unit
viewBox is half a pixel, so:

- strokes ≥ 2 units, features ≥ 3 units;
- at most 3 fills plus an outline;
- a distinct silhouette per kind (box, ball, triangle…), so kinds stay apart in grey;
- show the state by colour (`@state`) or by a large shape change (open lid vs bow), not by a small
  badge; below ~8 px only colour and silhouette read;
- details like props, letters or faces only where nodes are large (realm, core, project, agents).

`tools/check-theme.mjs` prints these as hints (not errors).

## 5. The package

```
garden/                 ← your theme folder (outside the repo, or themes/<id>/ inside it)
  theme.json
  task.svg
  task-done.svg
```

The zip holds `theme.json` at its top (or inside its one top folder) and the `.svg` files.
Other files are ignored with a warning; `.svg` files theme.json does not name are reported as
unused. Refused zips: paths with `..`, `.`, a leading `/`, a drive letter, backslashes; symlinks;
encryption; nested archives; ZIP64; compression other than stored/deflate; duplicate names; more
than 1 MiB zipped, 2 MiB unpacked, 200 entries, or 100:1 compression for one entry.

## 6. Build, check, import, iterate

All commands run in the TRAM Kit repo root. `check-theme.mjs` needs esbuild from the
build tooling; if it says the tooling is not installed, run `node build/deps.mjs install` once.

1. **Check** the folder (or a zip) with the plugin's own importer, sanitiser and checks:

   ```sh
   node tools/check-theme.mjs ~/themes/garden
   ```

   It prints, in order: the worker's log line (for a folder the zip is a temporary one named
   after the folder); `REFUSED …` and nothing else if the package is refused; every entry the drawer
   would list as dropped or ignored; the panel's log line (only when something was dropped);
   `.svg` files in the folder that theme.json does not name (`not packed`); a `kept:` line with the
   colours, edges, marks, label and node size that passed; a grid of which drawing each kind gets
   in each state (`S` its own state drawing, `K` the kind's drawing, `s`/`k` the same borrowed from
   `task` or `session`, `·` the built-in look, blank for a state the kind never has); and hints (12 px rules, ≥ 3:1 colour contrast, dashes on thin
   lines; hints are advice, not errors). Exit code 0 = clean, 2 = imported with dropped or ignored
   entries, 1 = refused. Fix until it says `drawer: nothing dropped or ignored`.

2. **Build** the zip (it re-runs the same checks and fails on any problem):

   ```sh
   node tools/build-theme-zip.mjs ~/themes/garden --out ~/themes/garden.zip
   ```

   It packs theme.json and the files it names, lists each drawing's size and element count, and
   on the first problem stops with one line, `build-theme-zip: <what is wrong>`, and exit code 1
   (run the check for the whole list).

   Any zip tool works too (`cd garden && zip ../garden.zip theme.json *.svg`); then check the zip
   with `check-theme.mjs`.

3. **Look at it without Orca** (browser harness, no worker):

   ```sh
   node tools/check-theme.mjs ~/themes/garden.zip --seed /tmp/garden-seed.js
   node tools/serve-harness.mjs --port 0
   ```

   `--seed` works on a folder too. Open the printed URL (`?theme=light` instead of `?theme=dark`
   for light mode) and paste the seed file into the page's console: it stores the package as the
   worker would, selects it and reloads (the choice survives reloads and the mode switch). Check
   dark and light, a narrow (~360 px) and a wider (~500 px) window, the tree icons (expand the
   tree) and the legend. To look closely at one kind, zoom onto its first node in the console:

   ```js
   const s = __tram.view.sigma, k = s.getGraph().filterNodes((n, a) => a.node?.kind === 'session')[0]
   const d = s.getNodeDisplayData(k); s.getCamera().setState({ x: d.x, y: d.y, ratio: 0.03 })
   ```

4. **Import in Orca.** Open the palette button in the TRAM toolbar, press **Add theme…**, choose
   the zip in the file picker, then pick the theme under **Imported**.

5. **Read the outcome.**
   - The drawer's Imported part shows `Imported <name> <version> from <file> (time)` or
     `Import of <file> refused (time): <reason>. The current theme stays.` Under the theme, a
     folded **N entries dropped or ignored** list names each problem, e.g.
     `art.nodes.task.states.done dropped (foreignObject)` or
     `art.nodes.fact: ignored attributes: class`. A package the panel refuses shows
     `Refused: <reason>` and cannot be picked.
   - The plugin log (`orca plugin logs <key>`, the key from `orca plugin list`, e.g.
     `local.tram-kit` for a dev load; on Linux the command is `orca-ide`) has one worker line per
     import, `theme package garden.zip: imported garden` (with `with N warning(s): …`) or
     `theme package garden.zip: refused, current theme kept (<reason>)`, and one panel line per
     package version, `[tram] theme garden: N problem(s): …`.

6. **Iterate.** Edit, check, rebuild the zip **with a higher `version`** (the panel logs a version's
   problems once per session, and the drawer shows the version, so you see the new one arrived),
   then add it again with **Add theme…**: a package with the same `id` replaces the old one.

## 7. Worked example: a tiny 3-node theme

A "seed packet" theme for tasks, subtasks and facts, in full mode. Make a folder `seeds/` with
these four files.

`theme.json`:

```json
{
  "format": "tram.theme/1",
  "id": "seeds",
  "name": "Seeds",
  "version": "1.0.0",
  "author": "example",
  "colors": {
    "dark": { "done": "#4ade80", "progress": "#facc15" },
    "light": { "done": "#15803d", "progress": "#a16207" }
  },
  "art": {
    "mode": "full",
    "nodes": {
      "task": { "file": "packet.svg", "states": { "done": { "file": "sprout.svg" } } },
      "subtask": { "file": "packet.svg", "states": { "done": { "file": "sprout.svg" } } },
      "fact": { "file": "seed.svg" }
    }
  },
  "edges": { "tree": { "color": "@done", "width": 1.5, "dash": 3, "gap": 2 } },
  "marks": { "working": { "style": "sparkle", "color": "@progress" } }
}
```

`packet.svg` (a seed packet in the state's colour; one drawing for six states):

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
  <path d="M5 4h14v16H5z" fill="@state" stroke="@ink" stroke-width="2" stroke-linejoin="round"/>
  <path d="M5 8h14" stroke="@ink" stroke-width="2"/>
  <circle cx="12" cy="14" r="3" fill="@paper"/>
</svg>
```

`sprout.svg` (done: a sprout, a different silhouette):

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
  <path d="M12 21V11" stroke="@ink" stroke-width="2.5" stroke-linecap="round"/>
  <path d="M12 12C12 7 8 5 4 5c0 5 3 7 8 7zM12 12c0-4 3-6 8-6 0 4-3 6-8 6z" fill="@state" stroke="@ink" stroke-width="2" stroke-linejoin="round"/>
</svg>
```

`seed.svg` (facts: a seed in the memory colour):

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
  <ellipse cx="12" cy="12" rx="6.5" ry="9" fill="@state" stroke="@ink" stroke-width="2"/>
  <path d="M12 6v12" stroke="@paper" stroke-width="2" stroke-linecap="round"/>
</svg>
```

Then `node tools/check-theme.mjs seeds` should print `drawer: nothing dropped or ignored`, a grid
with `task` and `subtask` rows `K K K K S K K`, `fact` `K` in its three states, and no hints;
`node tools/build-theme-zip.mjs seeds --out seeds.zip` writes the package.

## 8. The Christmas theme

[`themes/christmas/`](../themes/christmas) covers every kind and state in full mode: gift boxes per
task state, baubles for facts, Santa and elves for agents, tinsel and candy-cane edges, sparkle and
snowfall. [Download christmas.zip](https://github.com/dev-6845284/tram-kit/releases/latest/download/christmas.zip)
(built from the latest release) and add it in the theme drawer with **Add theme…**. Its `alt/variants.json` shows how to keep alternatives (colours and drawings swapped,
built with `--variant <name>`). Read a few of its drawings before drawing your own: they follow
the 12 px rules above.

## 9. The Big icons theme

[`themes/big-icons/`](../themes/big-icons) is the opposite of an illustrated theme: a low-vision
icon set in full mode with `nodeSize` 1.8, no colours of its own (so Follow Orca and High contrast
graph still apply) and thicker lines. It has only five drawings, plain outlined silhouettes that
follow the built-in shape family: `circle.svg` (realm, core, trunk, branch, fact), `page.svg`
(summary, wave summary), `diamond.svg` (project, wave), `square.svg` (task; subtasks borrow it) and
`triangle.svg` (agent, sub-agent). Each is one `@state`-filled shape with a 2.5-unit `@ink`
outline and nothing inside: no per-state drawings and no `@paper` marks, so nothing small has to be
read and kinds stay apart even when blurred. Agents at work keep the `ring` mark, which the panel
draws around the node.
[Download big-icons.zip](https://github.com/dev-6845284/tram-kit/releases/latest/download/big-icons.zip)
(built from the latest release) and add it in the theme drawer with **Add theme…**.

The state is shown by the fill colour alone, so on the graph this theme relies on colour. TRAM
also shows the state in words elsewhere: the legend's Colours list names each colour, the note
view's state chip, the To-do list's state column, the tree row's tooltip (kind · state) and the
filter drawer's state checkboxes. Turn on High contrast graph for stronger state colours. Use it as
a starting point for a theme that must read at 8 px.

