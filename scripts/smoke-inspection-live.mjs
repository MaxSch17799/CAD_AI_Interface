// Real desktop/preload/broker/native reads against an already-open part.
// Uses isolated app data; never sends an AI prompt or changes CAD geometry.
import { _electron as electron, expect } from "@playwright/test";
import electronPath from "electron";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const env = {
  ...process.env,
  CAD_COPILOT_DATA_DIR: mkdtempSync(join(tmpdir(), "cad-inspection-ui-")),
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
    .getByRole("textbox", { name: "Engineering instruction" })
    .waitFor();
  const initial = await page.evaluate(() => window.cadCopilot.diagnose());
  const session = initial.diagnostics.sessions.find(
    (s) => s.program === "solidworks" && s.ready,
  );
  assert.ok(session, "Start one native SOLIDWORKS instance first.");
  const filter = (
    process.env.CAD_COPILOT_INSPECTION_DOCUMENT || ""
  ).toLowerCase();
  const doc = session.documents.find(
    (d) => d.kind === "part" && d.name.toLowerCase().includes(filter),
  );
  assert.ok(doc, "Open a matching part with more than ten dimensions first.");
  await page.evaluate((binding) => window.cadCopilot.bind(binding), {
    sessionId: session.id,
    documentId: doc.id,
  });
  await page.waitForFunction(
    async () => {
      const snapshot = await window.cadCopilot.snapshot();
      const project = snapshot.projects.find(
        (p) => p.id === snapshot.activeProjectId,
      );
      return (
        !snapshot.busy &&
        project.operations.some((op) => op.operation === "get_viewport")
      );
    },
    undefined,
    { timeout: 150000, polling: 500 },
  );
  await expect(
    page.getByRole("button", { name: "Dimensions", exact: true }),
  ).toBeEnabled({ timeout: 150000 });
  await expect
    .poll(
      async () =>
        (await page.locator(".cad-canvas-host[data-triangles]").count()) > 0 ||
        (await page
          .getByText(/full 3D preview exceeded/)
          .first()
          .isVisible()),
      { timeout: 30000 },
    )
    .toBe(true);
  const nativePreviewAvailable =
    (await page.locator(".cad-canvas-host[data-triangles]").count()) > 0;
  if (!nativePreviewAvailable)
    await expect(
      page.getByText(/full 3D preview exceeded/).first(),
    ).toBeVisible();
  await page.getByRole("button", { name: "Dimensions", exact: true }).click();
  await expect(
    page.getByRole("status", { name: "Task activity" }),
  ).toContainText("AI idle", { timeout: 10000 });
  const dimensions = page.getByRole("combobox", {
    name: "Native dimension",
    exact: true,
  });
  await expect(dimensions).toBeVisible({ timeout: 180000 });
  const firstCount = (await dimensions.locator("option").count()) - 1;
  assert.equal(firstCount, 10);
  const more = page.getByRole("button", {
    name: "Load more dimensions",
    exact: true,
  });
  await expect(more).toBeEnabled({ timeout: 180000 });
  await more.click();
  await expect(dimensions.locator("option")).toHaveCount(21, {
    timeout: 180000,
  });
  const state = await page.evaluate(() => window.cadCopilot.snapshot());
  const project = state.projects.find((p) => p.id === state.activeProjectId);
  assert.equal(project.cloudAllowed, false);
  assert.equal(project.messages.length, 0);
  assert.ok(
    project.operations.every((op) =>
      ["get_viewport", "inspect_geometry"].includes(op.operation),
    ),
  );
  assert.ok(
    project.operations
      .filter((op) => op.operation === "inspect_geometry")
      .every((op) => op.result.ok && typeof op.durationMs === "number"),
  );
  assert.deepEqual(errors, []);
  mkdirSync("artifacts", { recursive: true });
  await page.screenshot({ path: "artifacts/inspection-pagination-live.png" });
  const report = {
    passed: true,
    realDesktop: true,
    realSolidworks: true,
    aiPromptsSent: 0,
    geometryWrites: 0,
    firstDimensions: firstCount,
    afterLoadMore: 20,
    nativePreviewAvailable,
    errors,
  };
  writeFileSync(
    "artifacts/inspection-ui-live.json",
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify(report));
} catch (error) {
  mkdirSync("artifacts", { recursive: true });
  const page = (await app.windows())[0];
  await page
    ?.screenshot({ path: "artifacts/inspection-ui-failure.png" })
    .catch(() => {});
  throw error;
} finally {
  await app.close();
}
