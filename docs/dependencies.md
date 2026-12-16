# Dependencies

Generated on 2026-12-12 by `node tools/deps-table.mjs` from `build/package-lock.json`. Do not edit by hand.

**Summary:** 7 shipped packages, 1 shipped inlined helper(s), 7 build-only rows; 0 advisories in shipped code, 0 in build-only; 4 with a newer npm release.

**Legend.** *Shipped*: code that reaches Orca in `panel/vendor/` — bundled into `graph-libs.js` (from the esbuild
metafile of `build/bundle-options.mjs`) or copied by `build/build.mjs` (Lucide SVGs in `icons.js`). An advisory on a
shipped package fails the check. *Build-only*: build and type-check tools; they never ship, so their advisories are
warnings. *Latest*: newest version on npm (bold when newer than the lock). *Notices*: whether
`panel/vendor/THIRD_PARTY_NOTICES.txt` names the package and locked version. *Advisories*: [OSV.dev](https://osv.dev)
(npm ecosystem) for the locked version. Platform binaries of one scope and version share a row.

## Shipped

| Package | Locked | Latest | Licence | Ships in | Notices | Advisories |
| --- | --- | --- | --- | --- | --- | --- |
| [@sigma/node-image](https://www.npmjs.com/package/@sigma/node-image/v/4.0.2) | 4.0.2 | 4.0.2 | MIT | graph-libs.js (17584 B) | yes | none |
| [events](https://www.npmjs.com/package/events/v/3.3.0) | 3.3.0 | 3.3.0 | MIT | graph-libs.js (6159 B) | yes | none |
| [graphology](https://www.npmjs.com/package/graphology/v/0.26.0) | 0.26.0 | 0.26.0 | MIT | graph-libs.js (61046 B) | yes | none |
| [graphology-layout-forceatlas2](https://www.npmjs.com/package/graphology-layout-forceatlas2/v/0.10.1) | 0.10.1 | 0.10.1 | MIT | graph-libs.js (16581 B) | yes | none |
| [graphology-utils](https://www.npmjs.com/package/graphology-utils/v/2.5.2) | 2.5.2 | 2.5.2 | MIT | graph-libs.js (1888 B) | yes | none |
| [lucide-static](https://www.npmjs.com/package/lucide-static/v/1.89.0) | 1.89.0 | **1.91.0** (newer) | ISC | panel/vendor/icons.js | yes | none |
| [sigma](https://www.npmjs.com/package/sigma/v/4.0.6) | 4.0.6 | **4.1.0** (newer) | MIT | graph-libs.js (392515 B) | yes | none |

## Shipped, not in the lockfile

Inlined into a shipped package's own dist, so no lockfile entry, no version and no advisory lookup.

| Code | Inlined in | Licence | Version | Advisories |
| --- | --- | --- | --- | --- |
| regenerator-runtime (Babel helper) | @sigma/node-image, sigma | MIT | none (no package) | not checkable |

## Build-only

| Package | Locked | Latest | Licence | Used for | Advisories |
| --- | --- | --- | --- | --- | --- |
| @esbuild/* (26 platform binaries) | 0.28.2 | 0.28.2 | MIT | build (dev) | none |
| [@types/node](https://www.npmjs.com/package/@types/node/v/26.6.11) | 26.6.11 | **26.6.12** (newer) | MIT | build (dev) | none |
| @typescript/* (20 platform binaries) | 7.0.2 | 7.0.2 | Apache-2.0 | build (dev) | none |
| [esbuild](https://www.npmjs.com/package/esbuild/v/0.28.2) | 0.28.2 | 0.28.2 | MIT | build (dev) | none |
| [graphology-types](https://www.npmjs.com/package/graphology-types/v/0.24.8) | 0.24.8 | 0.24.8 | MIT | build (types or unused) | none |
| [typescript](https://www.npmjs.com/package/typescript/v/7.0.2) | 7.0.2 | 7.0.2 | Apache-2.0 | build (dev) | none |
| [undici-types](https://www.npmjs.com/package/undici-types/v/8.9.0) | 8.9.0 | **8.14.1** (newer) | MIT | build (dev) | none |
