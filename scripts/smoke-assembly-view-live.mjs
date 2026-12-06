import { _electron as electron, expect } from "@playwright/test";
import electronPath from "electron";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const native = JSON.parse(
  readFileSync("artifacts/solidworks-assembly-view-live.json", "utf8"),
);
const env = {
  ...process.env,
  CAD_COPILOT_DATA_DIR: mkdtempSync(join(tmpdir(), "cad-assembly-ui-")),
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
  page.on("pageerror", (e) => errors.push(String(e)));
  await page
    .getByRole("button", { name: "Work in SOLIDWORKS", exact: true })
    .click();
  const state = await page.evaluate(() => window.cadCopilot.snapshot());
  const cad = state.diagnostics.sessions.find(
    (s) => s.program === "solidworks",
  );
  const doc = cad.documents.find(
    (d) => d.path?.toLowerCase() === native.path.toLowerCase(),
  );
  assert.ok(doc, "Synthetic assembly must be open");
  assert.equal(doc.kind, "assembly");
  await page
    .getByRole("combobox", { name: "CAD document", exact: true })
    .selectOption(doc.id);
  await page
    .locator(".cad-canvas-host[data-snapshot]")
    .waitFor({ timeout: 180000 });
  await expect(page.locator(".cad-body-row")).toHaveCount(2, {
    timeout: 180000,
  });
  await page
    .getByRole("button", { name: "Read components and mates", exact: true })
    .click();
  await expect(page.locator(".assembly-component-list details")).toHaveCount(
    2,
    { timeout: 180000 },
  );
  assert.equal(
    await page
      .getByRole("button", { name: "Review face feature", exact: true })
      .count(),
    0,
  );
  if (
    await page.getByRole("button", { name: "Focus model", exact: true }).count()
  )
    await page
      .getByRole("button", { name: "Focus model", exact: true })
      .click();
  mkdirSync("artifacts", { recursive: true });
  await page.screenshot({ path: "artifacts/assembly-workspace-live.png" });
  const final = await page.evaluate(() => window.cadCopilot.snapshot());
  const p = final.projects.find((p) => p.id === final.activeProjectId);
  assert.ok(
    p.operations.every((o) =>
      ["get_viewport", "get_assembly_structure"].includes(o.operation),
    ),
  );
  assert.deepEqual(errors, []);
  writeFileSync(
    "artifacts/assembly-desktop-live.json",
    JSON.stringify(
      {
        passed: true,
        realDesktop: true,
        realWebGL: true,
        realSolidworks: true,
        document: doc,
        readOnly: true,
        componentCount: 2,
        errors,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS: native assembly rendered inside the desktop with two transformed component bodies, component/mate inspector and no modelling writes.",
  );
} catch (error) {
  const page = (await app.windows())[0];
  mkdirSync("artifacts", { recursive: true });
  if (page)
    await page
      .screenshot({ path: "artifacts/assembly-ui-failure.png" })
      .catch(() => {});
  throw error;
} finally {
  await app.close();
}
