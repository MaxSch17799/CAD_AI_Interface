// Real renderer/preload, mocked review handler. No AI or native writes.
import { _electron as electron, expect } from "@playwright/test";
import electronPath from "electron";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const env = {
  ...process.env,
  CAD_COPILOT_DATA_DIR: mkdtempSync(join(tmpdir(), "cad-staged-ui-")),
};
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
  const snapshot = await page.evaluate(() => window.cadCopilot.diagnose());
  const p = snapshot.projects.find((p) => p.id === snapshot.activeProjectId);
  p.binding = { sessionId: "solidworks:fixture", documentId: "__new__" };
  const w = {
    id: "00000000-0000-4000-8000-000000000001",
    spec: {
      summary: "Checked mounting plate with two saved stages",
      pauseBetweenStages: true,
      stages: [
        {
          title: "Plate blank",
          operation: "build_part",
          arguments: { name: "Fixture", steps: [] },
          checks: {
            bodyCount: 1,
            volumeMm3: { expected: 40000, tolerance: 0.01 },
          },
        },
        {
          title: "Mounting hole",
          operation: "modify_part",
          arguments: { steps: [] },
          checks: {
            bodyCount: 1,
            volumeMm3: { expected: 39842.92, tolerance: 0.01 },
          },
        },
      ],
    },
    binding: p.binding,
    sha256: "fixture",
    status: "pending",
    createdAt: new Date().toISOString(),
    stages: [{ status: "unstarted" }, { status: "unstarted" }],
  };
  p.cadWorkflows = [w];
  await app.evaluate(({ ipcMain }) => {
    globalThis.stagedReview = [];
    ipcMain.removeHandler("cad:review-workflow");
    ipcMain.handle("cad:review-workflow", (_e, ...args) => {
      globalThis.stagedReview.push(args);
    });
  });
  const emit = (state) =>
    app.evaluate(
      ({ BrowserWindow }, snapshot) =>
        BrowserWindow.getAllWindows()[0].webContents.send("app:event", {
          type: "snapshot",
          snapshot,
        }),
      state,
    );
  await emit(snapshot);
  const card = page.getByRole("region", { name: "CAD stage workflow" });
  await expect(
    card.getByRole("button", { name: "Approve workflow", exact: true }),
  ).toBeEnabled();
  await card
    .getByRole("button", { name: "Approve workflow", exact: true })
    .click();
  assert.deepEqual(await app.evaluate(() => globalThis.stagedReview), [
    [w.id, "approve", undefined, 0],
  ]);
  w.status = "paused";
  w.stages[0] = {
    status: "verified",
    write: { ok: true },
    save: { ok: true },
    checks: [
      {
        requirement: "Whole-part volume (mm³)",
        status: "passed",
        measured: 40000,
      },
    ],
  };
  await emit(snapshot);
  await expect(
    card.getByText("Verified and saved", { exact: false }),
  ).toBeVisible();
  await card
    .getByRole("button", { name: "Continue with stage 2", exact: true })
    .click();
  assert.deepEqual((await app.evaluate(() => globalThis.stagedReview)).at(-1), [
    w.id,
    "continue",
    undefined,
    1,
  ]);
  p.binding = { ...p.binding, documentId: "other" };
  await emit(snapshot);
  await expect(
    card.getByRole("button", { name: "Continue with stage 2" }),
  ).toBeDisabled();
  await card
    .getByRole("textbox", { name: "Workflow changes" })
    .fill("Use a smaller hole.");
  await card.getByRole("button", { name: "Request revised workflow" }).click();
  assert.deepEqual((await app.evaluate(() => globalThis.stagedReview)).at(-1), [
    w.id,
    "changes",
    "Use a smaller hole.",
    undefined,
  ]);
  w.status = "failed";
  w.error = "Stage geometry did not meet the reviewed checks.";
  w.stages[1] = {
    status: "failed",
    write: { ok: true },
    checks: [
      {
        requirement: "Whole-part volume (mm³)",
        measured: 30000,
        status: "failed",
      },
    ],
  };
  await emit(snapshot);
  await expect(card.getByRole("button", { name: /Continue/ })).toHaveCount(0);
  await expect(card.getByRole("alert")).toHaveText(w.error);
  mkdirSync("artifacts", { recursive: true });
  await page.screenshot({ path: "artifacts/staged-workflow-ui.png" });
  assert.deepEqual(errors, []);
  writeFileSync(
    "artifacts/staged-workflow-ui.json",
    JSON.stringify(
      {
        passed: true,
        realRenderer: true,
        mockedReview: true,
        expectedStageBound: true,
        staleTargetDisabled: true,
        failedWritesNotOfferedReplay: true,
        errors,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS: staged approval/Continue/changes, saved checks, stale target and terminal failure UI; no AI/native writes.",
  );
} finally {
  await app.close();
}
