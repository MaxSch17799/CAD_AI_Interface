import { _electron as electron } from "@playwright/test";
import electronPath from "electron";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const env = {
  ...process.env,
  CAD_COPILOT_DATA_DIR: mkdtempSync(join(tmpdir(), "cad-sw-desktop-")),
};
delete env.ELECTRON_RUN_AS_NODE;
const app = await electron.launch({
  executablePath: process.env.CAD_COPILOT_PACKAGED_EXE || electronPath,
  args: process.env.CAD_COPILOT_PACKAGED_EXE ? [] : ["."],
  env,
  timeout: 30000,
});
try {
  const page = await app.firstWindow();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page
    .getByRole("button", { name: "Check connections", exact: true })
    .click();
  await page
    .getByText("Ready for inspection", { exact: true })
    .waitFor({ timeout: 30000 });
  const snapshot = await page.evaluate(() => window.cadCopilot.snapshot());
  const session = snapshot.diagnostics.sessions.find(
    (s) => s.program === "solidworks",
  );
  const document = session.documents.find((d) =>
    /sw-synthetic-.+\.SLDPRT$/i.test(d.path || ""),
  );
  if (!document) throw new Error("Synthetic SOLIDWORKS part is not open.");
  await page
    .getByRole("combobox", { name: "CAD session" })
    .selectOption(session.id);
  await page
    .getByRole("combobox", { name: "CAD document" })
    .selectOption(document.id);
  await page.getByRole("button", { name: "Inspect", exact: true }).click();
  await page
    .locator(".native-features")
    .getByText("CADCopilotSmokeBlock")
    .waitFor();
  if (
    !(await page
      .getByRole("button", { name: "Validate", exact: true })
      .isDisabled())
  )
    throw new Error("Unsupported validation appears enabled.");
  const running = await page.evaluate(() =>
    window.cadCopilot.launchCad("solidworks"),
  );
  if (!running.includes("already running"))
    throw new Error("Launcher did not guard running instance.");
  await page.getByRole("button", { name: "Selection", exact: true }).click();
  await page.getByText('"selection":', { exact: false }).waitFor();
  if (errors.length) throw new Error(errors.join("\n"));
  mkdirSync("artifacts", { recursive: true });
  await page.screenshot({ path: "artifacts/solidworks-desktop-live.png" });
  writeFileSync(
    "artifacts/solidworks-desktop-live.json",
    JSON.stringify(
      {
        passed: true,
        realElectron: true,
        realSolidworks: true,
        errors,
        document,
        launchGuard: running,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS: desktop IPC/broker/live SOLIDWORKS inspection and selection, capability-aware controls, and running-instance launch guard.",
  );
} finally {
  await app.close();
}
