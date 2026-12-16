// esbuild options for panel/vendor/graph-libs.js, shared by build/build.mjs and
// tools/deps-table.mjs (which rebuilds in memory with a metafile to see what ships).
// Bare imports resolve from the build tooling install outside the plugin folder (build/deps.mjs).
import { depsModules } from "./deps.mjs";

export const entryPoint = new URL("./src/graph-libs.ts", import.meta.url).pathname;
export const outfile = new URL("../panel/vendor/graph-libs.js", import.meta.url).pathname;

export const bundleOptions = {
  entryPoints: [entryPoint],
  outfile,
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  minify: true,
  legalComments: "eof",
  nodePaths: [depsModules()],
};
