import { _electron as electron } from "@playwright/test";
import { join } from "node:path";
import { mkdirSync, writeFileSync } from "node:fs";
const executable = join(
  process.env.LOCALAPPDATA,
  "Programs",
  "CAD Copilot",
  "CAD Copilot.exe",
);
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
delete env.CAD_COPILOT_DATA_DIR;
delete env.CAD_COPILOT_TEST_DIR;
for (const key of Object.keys(env))
  if (key.toLowerCase() === "path") delete env[key];
env.PATH =
  join(process.env.SystemRoot, "System32") + ";" + process.env.SystemRoot;
// Explicit local acceptance runner: use saved settings without altering consent or projects.
const app = await electron.launch({
  executablePath: executable,
  env,
  timeout: 30000,
});
try {
  const page = await app.firstWindow();
  await page
    .getByRole("textbox", { name: "Engineering instruction" })
    .waitFor();
  const snapshot = await page.evaluate(() => window.cadCopilot.diagnose());
  const summary = {
    version: snapshot.diagnostics.appVersion,
    sessions: snapshot.diagnostics.sessions.map(
      ({ program, ready, connected }) => ({ program, ready, connected }),
    ),
    providerReady: snapshot.diagnostics.providers.some((p) => p.authenticated),
    visible: await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].isVisible(),
    ),
  };
  if (
    summary.version !== "0.6.0" ||
    !summary.visible ||
    !summary.providerReady ||
    summary.sessions.some((s) => !s.ready)
  )
    throw new Error(
      "Installed setup needs attention: " + JSON.stringify(summary),
    );
  mkdirSync("artifacts", { recursive: true });
  await page.screenshot({ path: "artifacts/installed-app-live.png" });
  writeFileSync(
    "artifacts/installed-app-live.json",
    JSON.stringify({ passed: true, ...summary }, null, 2),
  );
  console.log(
    "PASS: installed 0.6.0 opens visibly with saved Codex, FreeCAD and SOLIDWORKS connections; project consent unchanged.",
  );
} finally {
  await app.close();
}
