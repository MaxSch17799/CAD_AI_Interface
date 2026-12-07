import { build } from "esbuild";
await build({
  entryPoints: ["apps/desktop/main/math-runtime.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  outfile: "dist/main/math-runtime.cjs",
  target: "node22",
  minify: true,
});
