// Real packaged desktop, Codex proposal, review buttons, native stages and embedded view.
import { _electron as electron, expect } from "@playwright/test";
import electronPath from "electron";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
const directory = resolve("artifacts", `staged-ui-${randomUUID()}`);
mkdirSync(directory, { recursive: true });
const preservation = resolve("artifacts/staged-ui-preservation.json");
const python = join(
  process.env.LOCALAPPDATA,
  "CAD Copilot/runtimes/solidworks/Scripts/python.exe",
);
const guard = (mode) =>
  execFileSync(python, ["scripts/stage-native-guard.py", mode, preservation], {
    encoding: "utf8",
    windowsHide: true,
  });
guard("capture");
const env = { ...process.env, CAD_COPILOT_DATA_DIR: directory };
delete env.ELECTRON_RUN_AS_NODE;
const app = await electron.launch({
  executablePath: process.env.CAD_COPILOT_PACKAGED_EXE || electronPath,
  args: process.env.CAD_COPILOT_PACKAGED_EXE ? [] : ["."],
  env,
  timeout: 30000,
});
const spec = {
  summary: "Synthetic desktop stage qualification",
  pauseBetweenStages: true,
  stages: [
    {
      title: "Plate blank",
      operation: "build_part",
      arguments: {
        name: "Staged_Qualification",
        steps: [
          { action: "box", name: "Base", width: 100, height: 80, depth: 5 },
        ],
      },
      checks: { bodyCount: 1, volumeMm3: { expected: 40000, tolerance: 0.01 } },
    },
    {
      title: "Blind hole",
      operation: "modify_part",
      arguments: {
        steps: [
          {
            action: "hole",
            name: "BlindHole",
            diameter: 10,
            face: "+z",
            center: [25, 30, 5],
            depth: 2,
          },
        ],
      },
      checks: {
        bodyCount: 1,
        volumeMm3: { expected: 40000 - 50 * Math.PI, tolerance: 0.01 },
      },
    },
  ],
};
const project = async () => {
  const s = await app
    .firstWindow()
    .then((p) => p.evaluate(() => window.cadCopilot.snapshot()));
  return s.projects.find((p) => p.id === s.activeProjectId);
};
try {
  const page = await app.firstWindow(),
    errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page
    .getByRole("textbox", { name: "Engineering instruction" })
    .waitFor();
  const s = await page.evaluate(() => window.cadCopilot.diagnose());
  const session = s.diagnostics.sessions.find(
    (s) => s.program === "solidworks" && s.ready,
  );
  assert.ok(session, "Exactly one ready SOLIDWORKS instance is required.");
  await page.evaluate((b) => window.cadCopilot.bind(b), {
    sessionId: session.id,
    documentId: "__new__",
  });
  await page.getByRole("checkbox", { name: /Allow this project/ }).check();
  await page
    .getByRole("textbox", { name: "Engineering instruction" })
    .fill(
      `Synthetic qualification only. Call propose_cad_workflow once using exactly this JSON; no other CAD tools, no changes to values, no extra tasks. Do not start any native writes before the review buttons. ${JSON.stringify(spec)}`,
    );
  await page
    .getByRole("textbox", { name: "Engineering instruction" })
    .press("Enter");
  await expect
    .poll(
      async () => {
        const p = await project();
        return Boolean(p.cadWorkflows?.some((w) => w.status === "pending"));
      },
      { timeout: 150000, intervals: [1000] },
    )
    .toBe(true);
  let p = await project(),
    w = p.cadWorkflows[0];
  assert.deepEqual(w.spec, spec);
  assert.equal(p.operations.length, 0);
  const card = page.getByRole("region", { name: "CAD stage workflow" });
  await card
    .getByRole("button", { name: "Approve workflow", exact: true })
    .click();
  const waitForStatus = async (status) =>
    expect
      .poll(
        async () => {
          const p = await project(),
            w = p.cadWorkflows?.[0];
          if (w?.status === "failed") throw Error(w.error);
          return w?.status;
        },
        { timeout: 240000, intervals: [1000] },
      )
      .toBe(status);
  await waitForStatus("paused");
  p = await project();
  w = p.cadWorkflows[0];
  const state = JSON.parse(readFileSync(preservation, "utf8"));
  state.fixturePaths = [w.stages[0].save.data.path];
  writeFileSync(preservation, JSON.stringify(state, null, 2));
  await page.getByRole("button", { name: "Model & chat", exact: true }).click();
  await expect(page.locator("canvas").first()).toBeVisible({ timeout: 120000 });
  await expect(
    card.getByRole("button", { name: "Continue with stage 2", exact: true }),
  ).toBeEnabled({ timeout: 120000 });
  await card
    .getByRole("button", { name: "Continue with stage 2", exact: true })
    .click();
  await waitForStatus("completed");
  p = await project();
  w = p.cadWorkflows[0];
  assert.ok(
    w.stages.every(
      (s) =>
        s.status === "verified" &&
        s.save.ok &&
        s.checks.every((c) => c.status === "passed"),
    ),
  );
  assert.equal(
    p.operations.filter((o) => o.operation === "build_part").length,
    1,
  );
  assert.equal(
    p.operations.filter((o) => o.operation === "modify_part").length,
    1,
  );
  assert.ok(
    p.operations.some((o) => o.operation === "get_viewport" && o.result.ok),
  );
  assert.deepEqual(errors, []);
  await page.screenshot({ path: "artifacts/staged-native-desktop.png" });
  writeFileSync(
    "artifacts/staged-native-desktop.json",
    JSON.stringify(
      {
        passed: true,
        packaged: !!process.env.CAD_COPILOT_PACKAGED_EXE,
        liveCodex: true,
        realSolidworks: true,
        realReviewButtons: true,
        embeddedView: true,
        stages: w.stages,
        usage: p.usage,
        errors,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS: real desktop Codex proposal, Approve/Continue buttons, native saved stages and embedded 3D view.",
  );
} finally {
  await app.close();
  console.log(guard("cleanup").trim());
}
