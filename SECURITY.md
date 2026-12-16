# Security

Please report a vulnerability privately through GitHub's **Report a vulnerability** button
(Security → Advisories) on this repository, not in a public issue. Include the plugin version,
what an attacker can do, and the steps to reproduce, with synthetic data only.

You can expect a first answer within a week. Fixes ship as a new `vX.Y.Z` release; the advisory is
published once it is out.

In scope: the theme package reader and SVG sanitiser (`src/worker/zip.ts`, `theme-import.ts`,
`panel/tram/svg-sanitize.js`), quoting of the SSH commands (`src/worker/ssh.ts`), note paths that
escape the vault, and anything that lets vault content leave the machine.
