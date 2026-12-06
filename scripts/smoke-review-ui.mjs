// Real renderer/preload test with mocked main handlers; no CAD writes or cloud requests.
import { _electron as electron } from "@playwright/test";
import electronPath from "electron";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const env = {
  ...process.env,
  CAD_COPILOT_DATA_DIR: mkdtempSync(join(tmpdir(), "cad-review-ui-")),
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
    .getByRole("textbox", { name: "Engineering instruction" })
    .waitFor();
  const fixture = await page.evaluate(() => window.cadCopilot.diagnose());
  const project = fixture.projects.find(
    (p) => p.id === fixture.activeProjectId,
  );
  project.cloudAllowed = true;
  fixture.diagnostics.providers = [
    {
      id: "codex",
      name: "test",
      installed: true,
      connected: true,
      authenticated: true,
      models: [],
      capabilities: [],
      detail: "UI fixture",
    },
  ];
  await app.evaluate(({ ipcMain }) => {
    globalThis.reviewSmoke = { sent: [], decisions: [] };
    ipcMain.removeHandler("agent:send");
    ipcMain.handle("agent:send", (_event, text) => {
      globalThis.reviewSmoke.sent.push(text);
    });
    ipcMain.removeHandler("cad:review-plan");
    ipcMain.handle("cad:review-plan", (_event, ...args) => {
      globalThis.reviewSmoke.decisions.push(args);
    });
  });
  const emit = async (state) =>
    app.evaluate(
      ({ BrowserWindow }, snapshot) =>
        BrowserWindow.getAllWindows()[0].webContents.send("app:event", {
          type: "snapshot",
          snapshot,
        }),
      state,
    );
  await emit(fixture);
  const input = page.getByRole("textbox", { name: "Engineering instruction" });
  await input.fill("Line one");
  await input.press("Shift+Enter");
  await input.pressSequentially("Line two");
  assert.equal(await input.inputValue(), "Line one\nLine two");
  assert.equal(
    (await app.evaluate(() => globalThis.reviewSmoke.sent)).length,
    0,
  );
  await input.press("Enter");
  await page.waitForTimeout(100);
  assert.deepEqual(await app.evaluate(() => globalThis.reviewSmoke.sent), [
    "Line one\nLine two",
  ]);
  assert.equal(await input.inputValue(), "");
  await input.fill("IME draft");
  await input.dispatchEvent("keydown", {
    key: "Enter",
    isComposing: true,
    bubbles: true,
  });
  assert.equal(
    (await app.evaluate(() => globalThis.reviewSmoke.sent)).length,
    1,
  );
  const working = structuredClone(fixture);
  working.busy = true;
  working.task = {
    projectId: project.id,
    startedAt: new Date(Date.now() - 2000).toISOString(),
    stopping: false,
  };
  working.events = [
    {
      type: "progress",
      message: "Creating roof profile (2/8)",
      timestamp: new Date().toISOString(),
    },
  ];
  await emit(working);
  await page
    .getByRole("status", { name: "Task activity" })
    .getByText("Creating roof profile (2/8)")
    .waitFor();
  assert.equal(
    await page
      .locator(".working-live .working-orb")
      .evaluate((e) => getComputedStyle(e).animationName),
    "cad-pulse",
  );
  const before = await page.getByLabel("Task elapsed time").textContent();
  await page.waitForTimeout(1100);
  assert.notEqual(
    await page.getByLabel("Task elapsed time").textContent(),
    before,
  );
  await input.press("Enter");
  assert.equal(
    (await app.evaluate(() => globalThis.reviewSmoke.sent)).length,
    1,
  );
  assert.equal(await input.inputValue(), "IME draft");
  mkdirSync("artifacts", { recursive: true });
  await page.screenshot({ path: "artifacts/review-working-ui.png" });
  const inspection = structuredClone(working);
  inspection.task = {
    ...inspection.task,
    id: "local-read",
    kind: "cad",
    label: "Inspecting CAD",
    operation: "inspect_geometry",
  };
  inspection.events = [
    {
      type: "progress",
      message: "Codex is planning an earlier request",
      timestamp: new Date().toISOString(),
      taskId: "previous-ai",
    },
    {
      type: "progress",
      message: "Reading native dimensions",
      timestamp: new Date().toISOString(),
      taskId: "local-read",
    },
  ];
  await emit(inspection);
  const localActivity = page.getByRole("status", { name: "Task activity" });
  await localActivity.getByText("Inspecting CAD", { exact: true }).waitFor();
  assert.match(
    await localActivity.textContent(),
    /Local CAD operation · AI idle/,
  );
  assert.doesNotMatch(await localActivity.textContent(), /Codex is planning/);
  await page.screenshot({ path: "artifacts/local-cad-activity-ui.png" });
  const makePlan = (id) => ({
    id,
    summary: "Create a native block with a rounded edge.",
    operation: "build_part",
    arguments: {
      name: "Review block",
      steps: [
        { action: "box", name: "Body", width: 20, height: 20, depth: 20 },
      ],
    },
    binding: project.binding ?? {
      sessionId: "solidworks:fixture",
      documentId: "__new__",
    },
    createdAt: new Date().toISOString(),
    status: "pending",
  });
  const reviewed = structuredClone(fixture);
  reviewed.projects.find((p) => p.id === project.id).binding =
    makePlan("x").binding;
  reviewed.projects.find((p) => p.id === project.id).cadPlans = [
    makePlan("request-change"),
  ];
  await emit(reviewed);
  await page
    .getByRole("button", { name: "Request changes", exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "Changes to this plan" })
    .fill("Use 30 mm width.");
  await page
    .getByRole("button", { name: "Submit changes", exact: true })
    .click();
  await page.waitForTimeout(100);
  assert.deepEqual(
    (await app.evaluate(() => globalThis.reviewSmoke.decisions))[0],
    ["request-change", "changes", "Use 30 mm width."],
  );
  reviewed.projects.find((p) => p.id === project.id).cadPlans = [
    makePlan("approve"),
  ];
  await emit(reviewed);
  await page.getByRole("button", { name: "Approve plan", exact: true }).click();
  await page.waitForTimeout(100);
  reviewed.projects.find((p) => p.id === project.id).cadPlans = [
    makePlan("decline"),
  ];
  await emit(reviewed);
  await page.getByRole("button", { name: "Decline", exact: true }).click();
  await page.waitForTimeout(100);
  const decisions = await app.evaluate(() => globalThis.reviewSmoke.decisions);
  assert.deepEqual(
    decisions.slice(1).map((d) => d.slice(0, 2)),
    [
      ["approve", "approve"],
      ["decline", "decline"],
    ],
  );
  await page.screenshot({ path: "artifacts/review-plan-ui.png" });
  assert.deepEqual(errors, []);
  writeFileSync(
    "artifacts/review-ui.json",
    JSON.stringify(
      {
        passed: true,
        realElectron: true,
        mockedMainHandlers: true,
        checks: [
          "Enter sends",
          "Shift+Enter newline",
          "IME preserved",
          "busy draft preserved",
          "animated activity",
          "elapsed time",
          "latest native activity",
          "local CAD is labeled AI idle and excludes old AI progress",
          "approve/decline/change controls",
        ],
        decisions,
        errors,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS: Enter/Shift+Enter/IME, animated latest activity and elapsed time, busy draft protection and concrete plan approval/change/decline controls.",
  );
} catch (error) {
  const page = (await app.windows())[0];
  mkdirSync("artifacts", { recursive: true });
  if (page)
    await page
      .screenshot({ path: "artifacts/review-ui-failure.png" })
      .catch(() => {});
  throw error;
} finally {
  await app.close();
}
