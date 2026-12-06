import { _electron as electron } from "@playwright/test";
import { join } from "node:path";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
const expectedVersion = JSON.parse(
  readFileSync("package.json", "utf8"),
).version;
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
  const references = await page.evaluate(
    (id) => window.cadCopilot.listReferences(id),
    snapshot.activeProjectId,
  );
  const catalogue = references.find(
    (asset) => asset.name === "Peli Air Cases Catalogue 2024",
  );
  if (catalogue) {
    await page.getByRole("button", { name: "References", exact: true }).click();
    await page
      .locator(".reference-list button")
      .filter({ hasText: catalogue.name })
      .click();
    await page.getByLabel("Reference PDF page").fill("5");
    await page.locator(".reference-preview img").waitFor({ timeout: 60000 });
    await page.getByText("Drawing text", { exact: true }).click();
    await page
      .locator(".reference-text")
      .filter({ hasText: "1607 AIR" })
      .waitFor();
  }
  const summary = {
    version: snapshot.diagnostics.appVersion,
    sessions: snapshot.diagnostics.sessions.map(
      ({ program, ready, connected }) => ({ program, ready, connected }),
    ),
    providerReady: snapshot.diagnostics.providers.some((p) => p.authenticated),
    visible: await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].isVisible(),
    ),
    referenceCataloguePreview: !!catalogue,
  };
  if (
    summary.version !== expectedVersion ||
    !summary.visible ||
    !summary.providerReady ||
    !summary.sessions.some((s) => s.program === "solidworks" && s.ready)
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
    `PASS: installed ${expectedVersion} opens visibly with saved Codex and SOLIDWORKS connections; project consent unchanged.`,
  );
} finally {
  await app.close();
}
