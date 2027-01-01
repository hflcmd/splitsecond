// Bundles the cubing.js solvers into one self-contained worker script (dynamic imports inlined).
// Run `node scripts/build-worker.mjs` after changing the pinned cubing version.
import { build } from "esbuild";

await build({
  entryPoints: ["node_modules/cubing/dist/lib/cubing/chunks/inside-KAVAZETT.js"],
  outfile: "src/lib/generated/solver-worker.js",
  bundle: true,
  format: "iife",
  platform: "browser",
  target: "es2022",
  minify: true,
  legalComments: "inline",
  external: ["node:*"],
  define: { "import.meta.url": "self.location.href" },
  banner: { js: "/* Generated from cubing.js (MPL-2.0 OR GPL-3.0-or-later), https://github.com/cubing/cubing.js */" },
});
