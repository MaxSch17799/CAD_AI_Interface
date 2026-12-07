import { build } from "esbuild";
import { build as buildVite } from "vite";
await buildVite();
await import("./build-math.mjs");
await build({
  entryPoints: ["apps/desktop/main/index.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  outfile: "dist/main/index.cjs",
  external: [
    "electron",
    "node:sqlite",
    "pdfjs-dist/*",
    "@napi-rs/canvas",
    "mathjs",
    "exceljs",
  ],
  target: "node22",
  sourcemap: true,
});
await build({
  entryPoints: ["apps/desktop/preload/index.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  outfile: "dist/preload/index.cjs",
  external: ["electron"],
  target: "node22",
});
