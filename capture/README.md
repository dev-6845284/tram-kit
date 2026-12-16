# readme-media

Images for the TRAM Kit README, kept on this orphan branch so they are not part of the plugin
folder Orca installs and hashes (`orca plugin inspect` counts every file in the repository tree).
The README links them as `https://github.com/dev-6845284/tram-kit/raw/readme-media/docs/media/<file>`.

Every image comes from the browser harness (`tools/serve-harness.mjs`) with a synthetic demo vault:
the deterministic fixture from `tools/make-fixture.mjs`, re-titled with fictional projects
("Weather app", "Recipe site") by `capture/retitle.mjs`. No real vault data. To rebuild:
`capture/make.sh` (see its header), then view every image before committing it.

| File | What |
| --- | --- |
| `docs/media/hero.gif` | dark theme: agents pulse, a live vault change, clicking a node, search, Esc and fit (`capture/story.js`; the pointer and the caption pill are drawn only for the recording) |
| `docs/media/light.png` | light theme, graph |
| `docs/media/dark-note.png` | dark theme, a task selected: its note and its neighbours |
| `docs/media/colour-blind.png` | the "Colour-blind safe" theme with the legend open |
| `docs/media/high-contrast.png` | the High contrast graph setting off and on (light theme) |
| `docs/media/text-size-150.png` | Text size 150 % |
