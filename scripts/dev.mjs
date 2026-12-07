import { spawn } from "node:child_process";
import { build } from "esbuild";
import { createServer } from "vite";
import electron from "electron";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
process.chdir(root);
let server, child;
let closing;
function close() {
  return (closing ??= (async () => {
    if (child?.exitCode === null && child.signalCode === null) child.kill();
    await server?.close();
  })());
}
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => {
    void close();
  });
try {
  console.log("[dev] Building the desktop main process and preload...");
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
  console.log("[dev] Starting the renderer server...");
  server = await createServer();
  await server.listen();
  console.log("[dev] Renderer ready at http://127.0.0.1:5173");
  const env = { ...process.env, CAD_COPILOT_DEV: "1" };
  delete env.ELECTRON_RUN_AS_NODE;
  child = spawn(electron, ["."], {
    cwd: root,
    stdio: "inherit",
    env,
    windowsHide: false,
  });
  child.once("spawn", () =>
    console.log(
      `[dev] Desktop process started (PID ${child.pid}). Keep this command running while using the app.`,
    ),
  );
  const code = await new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", (code) => resolve(code));
  });
  process.exitCode = code ?? 0;
  console.log(`[dev] Desktop closed (${process.exitCode}).`);
} catch (error) {
  console.error("[dev] Startup failed:", error);
  process.exitCode = 1;
} finally {
  await close();
}
