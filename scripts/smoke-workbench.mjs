// Real Electron/preload/local services. Synthetic files only; no CAD writes or AI prompts.
import { _electron as electron, expect } from "@playwright/test";
import electronPath from "electron";
import { mkdtempSync, mkdirSync, writeFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
const require = createRequire(import.meta.url),
  JSZip = require("jszip");
const directory = mkdtempSync(join(tmpdir(), "cad-workbench-ui-")),
  env = { ...process.env, CAD_COPILOT_DATA_DIR: directory };
delete env.ELECTRON_RUN_AS_NODE;
const app = await electron.launch({
  executablePath: process.env.CAD_COPILOT_PACKAGED_EXE || electronPath,
  args: process.env.CAD_COPILOT_PACKAGED_EXE ? [] : ["."],
  env,
  timeout: 30000,
});
try {
  const page = await app.firstWindow(),
    errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page
    .getByRole("textbox", { name: "Engineering instruction" })
    .waitFor();
  await page.getByRole("button", { name: "Workbench", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Document title" })
    .fill("Qualification specification");
  await page
    .getByRole("textbox", { name: "Document contents" })
    .fill("Published width: 20 mm. Assumption: R1 edges.");
  await page.getByRole("button", { name: "References", exact: true }).click();
  await page.getByRole("button", { name: "Workbench", exact: true }).click();
  await expect(
    page.getByRole("textbox", { name: "Document contents" }),
  ).toHaveValue("Published width: 20 mm. Assumption: R1 edges.");
  await page
    .getByRole("button", { name: "Create document", exact: true })
    .click();
  await expect(
    page.getByRole("button", {
      name: /Qualification specification.*revision 1/,
    }),
  ).toBeVisible();
  await page
    .getByRole("textbox", { name: "Document contents" })
    .fill("Published width: 25 mm. Assumption: R1 edges.");
  await page
    .getByRole("button", { name: "Save new revision", exact: true })
    .click();
  await expect(
    page.getByRole("button", {
      name: /Qualification specification.*revision 2/,
    }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Expand workbench", exact: true })
    .click();
  await page
    .getByRole("button", { name: "New engineering table", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Save and recalculate", exact: true })
    .click();
  await expect(page.locator(".engineering-grid output").last()).toContainText(
    "50",
    { timeout: 15000 },
  );
  await page
    .getByRole("textbox", { name: "Cell A1", exact: true })
    .fill("7 mm");
  await expect(page.locator(".engineering-grid")).toContainText(
    "Edited · recalculate",
  );
  assert.equal(await page.locator(".engineering-grid output").count(), 0);
  await page
    .getByRole("button", { name: "Save and recalculate", exact: true })
    .click();
  await expect(page.locator(".engineering-grid output").last()).toContainText(
    "70",
    { timeout: 15000 },
  );
  await page.getByRole("button", { name: "Export XLSX", exact: true }).click();
  await expect(page.getByLabel("Calculation result")).toContainText(
    "XLSX saved",
  );
  const state = await page.evaluate(() => window.cadCopilot.snapshot()),
    tableFolder = join(
      directory,
      "workspace",
      "projects",
      state.activeProjectId,
      "tables",
    ),
    xlsxName = readdirSync(tableFolder).find((f) => f.endsWith(".xlsx"));
  assert.ok(xlsxName);
  await app.evaluate(
    ({ dialog }, path) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [path],
      });
    },
    join(tableFolder, xlsxName),
  );
  await page.getByRole("button", { name: "Import XLSX…", exact: true }).click();
  await expect(page.locator(".reference-list")).toContainText(xlsxName, {
    timeout: 25000,
  });
  await expect(page.locator(".engineering-grid output").last()).toContainText(
    "70",
  );
  await page
    .getByRole("textbox", { name: "Calculation expression" })
    .fill("sqrt(3^2+4^2)");
  await page.getByRole("button", { name: "Calculate", exact: true }).click();
  await expect(page.getByLabel("Calculation result")).toHaveText("5", {
    timeout: 15000,
  });
  mkdirSync("artifacts", { recursive: true });
  await page.locator(".engineering-grid").scrollIntoViewIfNeeded();
  await page.screenshot({ path: "artifacts/workbench-ui.png" });
  await page
    .getByRole("button", { name: "Close expanded workbench", exact: true })
    .click();
  const zip = new JSZip();
  zip.file(
    "reference/model.step",
    "ISO-10303-21;\nDATA;\nENDSEC;\nEND-ISO-10303-21;",
  );
  zip.file("notes/readme.txt", "Unexecuted source notes.");
  const zipPath = join(directory, "manufacturer.zip");
  writeFileSync(zipPath, await zip.generateAsync({ type: "nodebuffer" }));
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [path],
    });
  }, zipPath);
  await page.getByRole("button", { name: "References", exact: true }).click();
  await page
    .getByRole("button", { name: "Attach files…", exact: true })
    .click();
  await page.getByRole("button", { name: "Inspect ZIP", exact: true }).click();
  await expect(page.locator(".reference-preview pre")).toContainText(
    "reference/model.step",
  );
  await page.getByRole("button", { name: "Extract ZIP", exact: true }).click();
  await expect(page.locator(".reference-list")).toContainText(
    "reference/model.step",
  );
  const snapshot = await page.evaluate(() => window.cadCopilot.snapshot()),
    project = snapshot.projects.find((p) => p.id === snapshot.activeProjectId);
  assert.equal(project.operations.length, 0);
  assert.equal(project.messages.length, 0);
  assert.equal(project.cloudAllowed, false);
  project.questions = [
    {
      id: randomUUID(),
      question: "Choose an envelope variant",
      details: "A concrete local question; no CAD authorization.",
      options: ["Compact", "Full size"],
      allowOther: true,
      createdAt: new Date().toISOString(),
      status: "pending",
    },
  ];
  await app.evaluate(({ ipcMain }) => {
    globalThis.questionAnswers = [];
    ipcMain.removeHandler("project:answer");
    ipcMain.handle("project:answer", (_event, ...args) => {
      globalThis.questionAnswers.push(args);
    });
  });
  await app.evaluate(
    ({ BrowserWindow }, state) =>
      BrowserWindow.getAllWindows()[0].webContents.send("app:event", {
        type: "snapshot",
        snapshot: state,
      }),
    snapshot,
  );
  await page.getByRole("button", { name: "Full size", exact: true }).click();
  assert.deepEqual(await app.evaluate(() => globalThis.questionAnswers), [
    [project.questions[0].id, "Full size"],
  ]);
  assert.deepEqual(errors, []);
  await page.screenshot({ path: "artifacts/question-card-ui.png" });
  writeFileSync(
    "artifacts/workbench-ui.json",
    JSON.stringify(
      {
        passed: true,
        realDesktop: true,
        documentRevisions: 2,
        unitTableRecalculated: true,
        xlsxExport: true,
        xlsxImport: true,
        zipIndexed: true,
        questionButtons: true,
        aiPromptsSent: 0,
        geometryWrites: 0,
        errors,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS: real desktop documents/revisions, unit table editing/recalculation, XLSX export, calculation worker, ZIP inspection/extraction and question buttons; no AI or CAD writes.",
  );
} finally {
  await app.close();
}
