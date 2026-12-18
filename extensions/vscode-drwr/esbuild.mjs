import * as esbuild from "esbuild";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../..");

const embedDist = path.join(repoRoot, "packages/drwr-embed/dist/index.js");
const coreDist = path.join(repoRoot, "packages/drwr-core/dist/index.js");

await esbuild.build({
  entryPoints: [path.join(here, "src/extension.ts")],
  bundle: true,
  platform: "node",
  format: "cjs",
  outfile: path.join(here, "dist/extension.js"),
  external: ["vscode"],
  sourcemap: true,
  alias: {
    "@drwr/embed": embedDist,
    "@drwr/core": coreDist,
  },
  logLevel: "info",
});