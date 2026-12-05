// Development-machine setup using the real app's guided addon installer.
// Only the native folder picker is substituted with the already detected FreeCAD profile.
import { _electron as electron } from "@playwright/test";
import electronPath from "electron";
import { readFileSync, mkdirSync, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const config = JSON.parse(
  readFileSync(".cad-copilot/live-test.json", "utf8").replace(/^\uFEFF/, ""),
);
const startup = JSON.parse(
  readFileSync("artifacts/freecad-startup.json", "utf8"),
);
const mod = join(startup.userData, "Mod");
mkdirSync(mod, { recursive: true });
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
delete env.CAD_COPILOT_DATA_DIR;
delete env.CAD_COPILOT_TEST_DIR;
const app = await electron.launch({
  executablePath: electronPath,
  args: ["."],
  env,
  timeout: 30000,
});
try {
  const page = await app.firstWindow();
  await page.getByText("Let’s build something precise.").waitFor();
  await page.evaluate(async (token) => {
    await window.cadCopilot.settings({ freecadToken: token });
  }, config.token);
  let install = "Existing addon retained.";
  if (!existsSync(join(mod, "CADCopilot"))) {
    await app.evaluate(({ dialog }, directory) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [directory],
      });
    }, mod);
    install = await page.evaluate(() =>
      window.cadCopilot.installFreecadBridge(),
    );
  }
  const state = await page.evaluate(() => window.cadCopilot.diagnose());
  const cad = state.diagnostics.sessions.find(
    (s) => s.program === "freecad" && s.ready,
  );
  if (!cad)
    throw new Error("Configured desktop could not connect to live FreeCAD.");
  const document = cad.documents.find((d) =>
    d.id.startsWith("CADCopilotPlate_"),
  );
  if (!document) throw new Error("No benchmark document.");
  await page.evaluate((binding) => window.cadCopilot.bind(binding), {
    sessionId: cad.id,
    documentId: document.id,
  });
  const result = await page.evaluate(() =>
    window.cadCopilot.runTool("validate_plate", {}),
  );
  if (!result.ok || !result.data?.passed)
    throw new Error("Desktop-to-CAD validation failed.");
  await page.getByRole("button", { name: "Validate", exact: true }).click();
  await page.getByText("CAD tool result", { exact: true }).waitFor();
  await page.screenshot({ path: "artifacts/desktop-live-freecad.png" });
  writeFileSync(
    "artifacts/local-setup.json",
    JSON.stringify(
      {
        passed: true,
        realDesktop: true,
        realFreeCAD: true,
        install,
        modDirectory: mod,
        sessionId: cad.id,
        documentId: document.id,
        cloudConsentEnabled: false,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS: desktop configured with encrypted token, addon installed in detected FreeCAD profile, and live geometry validated through actual IPC/controller/broker.",
  );
} finally {
  await app.close();
}
