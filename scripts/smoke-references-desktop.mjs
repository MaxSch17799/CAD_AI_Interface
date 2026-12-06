import { _electron as electron, expect } from "@playwright/test";
import electronPath from "electron";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";
const report = JSON.parse(
  readFileSync("artifacts/reference-live.json", "utf8"),
);
const image = join(
  report.workspace,
  "projects",
  report.projectId,
  "references",
  report.imageId + ".png",
);
const pdf = join(
  report.workspace,
  "projects",
  report.projectId,
  "references",
  report.download.data.reference.filename,
);
const native = JSON.parse(
  readFileSync("artifacts/solidworks-reference-live.json", "utf8"),
);
const step = resolve(
  "artifacts/solidworks-reference-live/projects",
  native.projectId,
  "exports/source-fixture.step",
);
const directory = mkdtempSync(join(tmpdir(), "cad-reference-ui-"));
const env = { ...process.env, CAD_COPILOT_DATA_DIR: directory };
delete env.ELECTRON_RUN_AS_NODE;
const launch = () =>
  electron.launch({
    executablePath: process.env.CAD_COPILOT_PACKAGED_EXE || electronPath,
    args: process.env.CAD_COPILOT_PACKAGED_EXE ? [] : ["."],
    env,
    timeout: 30000,
  });
let app = await launch();
const errors = [];
try {
  let page = await app.firstWindow();
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.getByRole("button", { name: "References", exact: true }).click();
  await expect(
    page.getByText("No references yet.", { exact: false }),
  ).toBeVisible();
  await app.evaluate(
    ({ dialog }, paths) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: paths,
      });
    },
    [image, pdf, step],
  );
  await page
    .getByRole("button", { name: "Attach files…", exact: true })
    .click();
  await expect(page.locator(".reference-list button")).toHaveCount(3);
  await expect(page.locator(".reference-preview img")).toBeVisible();
  await page
    .locator(".reference-list button")
    .filter({ hasText: "PDF" })
    .click();
  await page.getByLabel("Reference PDF page").fill("5");
  await expect(page.locator(".reference-preview img")).toBeVisible({
    timeout: 60000,
  });
  await page.getByText("Drawing text", { exact: true }).click();
  await expect(page.locator(".reference-text")).toContainText("1607 AIR");
  await page
    .getByRole("button", { name: "Expand reference", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByLabel("Reference zoom").fill("150");
  await page
    .getByRole("button", { name: "Close reference", exact: true })
    .click();
  await page.screenshot({ path: "artifacts/references-desktop.png" });
  const projectId = (await page.evaluate(() => window.cadCopilot.snapshot()))
    .activeProjectId;
  const wrong = await page.evaluate(async () => {
    try {
      await window.cadCopilot.previewReference(
        "00000000-0000-4000-8000-000000000000",
        "00000000-0000-4000-8000-000000000000",
      );
      return false;
    } catch {
      return true;
    }
  });
  assert.ok(wrong);
  await page
    .getByRole("button", { name: "Work in SOLIDWORKS", exact: true })
    .click();
  const assets = await page.evaluate(
    (projectId) => window.cadCopilot.listReferences(projectId),
    projectId,
  );
  const stepAsset = assets.find((a) => a.kind === "step");
  assert.ok(stepAsset);
  const importing = page.evaluate(
    (assetId) =>
      window.cadCopilot.runTool("import_reference_step", {
        assetId,
        name: "Packaged reference import",
      }),
    stepAsset.id,
  );
  await page
    .getByRole("button", { name: "Approve plan", exact: true })
    .click({ timeout: 30000 });
  const imported = await importing;
  assert.ok(imported.ok, JSON.stringify(imported));
  assert.ok(imported.data.validation.passed);
  assert.deepEqual(
    imported.data.massProperties.bounding_box_mm.size_mm.map(
      (n) => Math.round(n * 1e6) / 1e6,
    ),
    [30, 20, 10],
  );
  await page
    .locator('.cad-canvas-host[data-triangles="12"]')
    .waitFor({ timeout: 180000 });
  await app.close();
  app = await launch();
  page = await app.firstWindow();
  await page.getByRole("button", { name: "References", exact: true }).click();
  await expect(page.locator(".reference-list button")).toHaveCount(3);
  assert.equal(
    (await page.evaluate(() => window.cadCopilot.snapshot())).activeProjectId,
    projectId,
  );
  assert.deepEqual(errors, []);
  writeFileSync(
    "artifacts/references-desktop.json",
    JSON.stringify(
      {
        passed: true,
        packaged: !!process.env.CAD_COPILOT_PACKAGED_EXE,
        directory,
        projectId,
        errors,
        imported,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS: real Electron attachment IPC, image/PDF preview/zoom, approved native STEP import and 3D view, cross-project rejection, reference persistence and restart.",
  );
} finally {
  await app.close();
}
