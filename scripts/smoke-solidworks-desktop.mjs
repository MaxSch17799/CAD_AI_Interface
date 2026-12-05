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
    .getByRole("button", { name: "Work in SOLIDWORKS", exact: true })
    .click();
  const snapshot = await page.evaluate(() => window.cadCopilot.snapshot());
  const session = snapshot.diagnostics.sessions.find(
    (s) => s.program === "solidworks",
  );
  const document =
    session.documents.find((d) => /Dice.+\.SLDPRT$/i.test(d.path || "")) ||
    session.documents.find((d) => /\.SLDPRT$/i.test(d.path || ""));
  if (!document)
    throw new Error("Open a synthetic saved SOLIDWORKS part first.");
  await page
    .getByRole("combobox", { name: "CAD document" })
    .selectOption(document.id);
  await page
    .getByRole("button", { name: "Refresh model", exact: true })
    .click();
  await page.locator(".native-features").waitFor();
  const after = await page.evaluate(() => window.cadCopilot.snapshot());
  const project = after.projects.find((p) => p.id === after.activeProjectId);
  const read = project.operations.find(
    (o) => o.operation === "get_model_state",
  );
  if (
    !read?.result.ok ||
    read.result.data.name !== document.name ||
    !read.result.data.solidBodies?.length
  )
    throw new Error("Native part inspection did not match selected document.");
  const running = await page.evaluate(() =>
    window.cadCopilot.launchCad("solidworks"),
  );
  if (!running.includes("already running"))
    throw new Error("Launcher did not guard running instance.");
  await page.getByRole("button", { name: "Selection", exact: true }).click();
  await page.waitForFunction(async () =>
    (await window.cadCopilot.snapshot()).projects.some((p) =>
      p.operations.some((o) => o.operation === "get_selection" && o.result.ok),
    ),
  );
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
        document,
        errors,
        launchGuard: running,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS: desktop IPC/broker/live SOLIDWORKS inspection and selection, explicit target, model details and running-instance launch guard.",
  );
} finally {
  await app.close();
}
