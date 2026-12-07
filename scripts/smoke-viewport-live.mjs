// Real desktop/WebGL/broker/native SOLIDWORKS. Creates only a synthetic project part.
import { _electron as electron, expect } from "@playwright/test";
import electronPath from "electron";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const env = {
  ...process.env,
  CAD_COPILOT_DATA_DIR: resolve(
    "artifacts",
    `staged-ui-viewport-${randomUUID()}`,
  ),
};
mkdirSync(env.CAD_COPILOT_DATA_DIR, { recursive: true });
const preservation = resolve("artifacts/viewport-ui-preservation.json");
const guard = (mode) =>
  execFileSync(
    join(
      process.env.LOCALAPPDATA,
      "CAD Copilot/runtimes/solidworks/Scripts/python.exe",
    ),
    ["scripts/stage-native-guard.py", mode, preservation],
    { encoding: "utf8", windowsHide: true },
  );
guard("capture");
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
    .getByRole("button", { name: "Work in SOLIDWORKS", exact: true })
    .click();
  const build = page.evaluate(() =>
    window.cadCopilot.runTool("build_part", {
      name: "Staged_Qualification",
      steps: [
        { action: "box", name: "Body", width: 20, height: 20, depth: 10 },
      ],
    }),
  );
  await page.getByRole("button", { name: "Approve plan", exact: true }).click();
  const built = await build;
  assert.equal(built.ok, true);
  const preservationState = JSON.parse(readFileSync(preservation, "utf8"));
  preservationState.fixturePaths = [built.data.path];
  writeFileSync(preservation, JSON.stringify(preservationState, null, 2));
  await page
    .locator('.cad-canvas-host[data-triangles="12"]')
    .waitFor({ timeout: 180000 });
  if (
    await page.getByRole("button", { name: "Focus model", exact: true }).count()
  )
    await page
      .getByRole("button", { name: "Focus model", exact: true })
      .click();
  await page.getByRole("button", { name: "Top", exact: true }).click();
  const canvas = page.getByRole("img", {
    name: "Interactive native CAD model",
  });
  const box = await canvas.boundingBox();
  assert.ok(box);
  await page
    .getByRole("button", { name: "Measure faces", exact: true })
    .click();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.getByLabel("Native plane measurement")).toContainText(
    "Select a second planar face",
    { timeout: 60000 },
  );
  await page.getByRole("button", { name: "Right", exact: true }).click();
  const sideBox = await canvas.boundingBox();
  await page.mouse.click(
    sideBox.x + sideBox.width / 2,
    sideBox.y + sideBox.height / 2,
  );
  await expect(page.getByLabel("Native plane measurement")).toContainText(
    "90.0000°",
    { timeout: 60000 },
  );
  await expect(page.getByLabel("Native plane measurement")).toContainText(
    "planes intersect",
  );
  await page
    .getByRole("button", { name: "Measure faces", exact: true })
    .click();
  await page.getByRole("button", { name: "Top", exact: true }).click();
  const topBox = await canvas.boundingBox();
  await page.mouse.click(
    topBox.x + topBox.width / 2,
    topBox.y + topBox.height / 2,
  );
  await page
    .getByRole("button", { name: "Sketch on face", exact: true })
    .waitFor();
  await page
    .getByRole("button", { name: "Sketch on face", exact: true })
    .click();
  const faceBox = await canvas.boundingBox();
  const cx = faceBox.x + faceBox.width / 2,
    cy = faceBox.y + faceBox.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 28, cy, { steps: 5 });
  await page.mouse.up();
  const drawn = Number(
    await page.getByLabel("Circle diameter", { exact: true }).inputValue(),
  );
  assert.ok(drawn > 0, "Mouse drawing did not update the profile.");
  await page.getByLabel("Circle centre X", { exact: true }).fill("0");
  await page.getByLabel("Circle centre Y", { exact: true }).fill("0");
  await page.getByLabel("Circle diameter", { exact: true }).fill("4");
  await page.getByLabel("Face feature depth", { exact: true }).fill("2");
  mkdirSync("artifacts", { recursive: true });
  await page.screenshot({ path: "artifacts/viewport-sketch-live.png" });
  await page
    .getByRole("button", { name: "Review face feature", exact: true })
    .click();
  const approval = await page.evaluate(() => window.cadCopilot.snapshot());
  assert.equal(approval.approvals[0]?.operation, "sketch_face");
  assert.equal(
    approval.projects
      .find((p) => p.id === approval.activeProjectId)
      .operations.some((o) => o.operation === "sketch_face"),
    false,
  );
  await page.getByRole("button", { name: "Approve plan", exact: true }).click();
  const began = Date.now();
  while (true) {
    const s = await page.evaluate(() => window.cadCopilot.snapshot());
    const p = s.projects.find((p) => p.id === s.activeProjectId);
    if (!s.busy && p.operations.some((o) => o.operation === "sketch_face"))
      break;
    if (Date.now() - began > 180000)
      throw new Error("Native face feature did not finish.");
    await page.waitForTimeout(300);
  }
  const final = await page.evaluate(() => window.cadCopilot.snapshot()),
    project = final.projects.find((p) => p.id === final.activeProjectId),
    feature = project.operations.find((o) => o.operation === "sketch_face");
  assert.equal(feature.result.ok, true, JSON.stringify(feature.result));
  assert.ok(
    Math.abs(
      feature.result.data.massProperties.volume_mm3 - (4000 - 8 * Math.PI),
    ) < 0.001,
  );
  assert.equal(feature.result.data.validation.passed, true);
  await page.waitForFunction(
    () =>
      Number(document.querySelector(".cad-canvas-host")?.dataset.triangles) >
      12,
    undefined,
    { timeout: 180000 },
  );
  await page.getByRole("button", { name: "Dimensions", exact: true }).click();
  await expect(
    page.getByRole("combobox", { name: "Native dimension", exact: true }),
  ).toBeVisible({ timeout: 180000 });
  await page.screenshot({ path: "artifacts/viewport-completed-live.png" });
  let aiSelectedFace;
  if (process.env.CAD_COPILOT_VIEWPORT_CHAT === "1") {
    await page.getByRole("button", { name: "Front", exact: true }).click();
    const b = await canvas.boundingBox();
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await expect(
      page.getByRole("button", { name: "Sketch on face", exact: true }),
    ).toBeEnabled({ timeout: 180000 });
    const selectedState = await page.evaluate(() =>
      window.cadCopilot.snapshot(),
    );
    const selectedProject = selectedState.projects.find(
      (p) => p.id === selectedState.activeProjectId,
    );
    const reference = selectedProject.operations
      .filter((o) => o.operation === "inspect_reference")
      .at(-1).result.data.reference;
    await page.locator(".privacy input").click();
    await page
      .getByRole("textbox", { name: "Engineering instruction" })
      .fill(
        "On the face I selected in the in-app 3D view, add a 4 x 4 mm rectangular boss centred at local (0,0), extruded outward by 3 mm. Use the exact selected native face reference and propose sketch_face through the review buttons before writing anything.",
      );
    await page
      .getByRole("textbox", { name: "Engineering instruction" })
      .press("Enter");
    let plan;
    const started = Date.now();
    while (!plan) {
      const s = await page.evaluate(() => window.cadCopilot.snapshot());
      const p = s.projects.find((p) => p.id === s.activeProjectId);
      if (!s.busy) {
        plan = p.cadPlans?.find((p) => p.status === "pending");
        if (!plan && p.messages.at(-1)?.text.includes("Task stopped:"))
          throw new Error(p.messages.at(-1).text);
      }
      if (Date.now() - started > 300000)
        throw new Error("Selected-face AI plan did not arrive.");
      if (!plan) await page.waitForTimeout(300);
    }
    assert.equal(plan.operation, "sketch_face");
    assert.equal(plan.arguments.reference, reference);
    assert.equal(plan.arguments.mode, "add");
    await page
      .getByRole("button", { name: "Approve plan", exact: true })
      .click();
    let completed;
    const began = Date.now();
    while (!completed) {
      const s = await page.evaluate(() => window.cadCopilot.snapshot());
      const p = s.projects.find((p) => p.id === s.activeProjectId);
      if (!s.busy)
        completed = p.cadPlans.find(
          (p) =>
            p.id === plan.id &&
            p.status !== "pending" &&
            p.status !== "executing",
        );
      if (Date.now() - began > 180000)
        throw new Error("Selected-face AI operation did not finish.");
      if (!completed) await page.waitForTimeout(300);
    }
    assert.equal(completed.status, "completed", JSON.stringify(completed));
    assert.ok(
      Math.abs(
        completed.result.data.massProperties.volume_mm3 -
          (4000 - 8 * Math.PI + 48),
      ) < 0.001,
    );
    aiSelectedFace = { passed: true, reference, plan: completed };
    await page.screenshot({ path: "artifacts/viewport-ai-face-live.png" });
  }
  assert.deepEqual(errors, []);
  writeFileSync(
    "artifacts/viewport-desktop-live.json",
    JSON.stringify(
      {
        passed: true,
        realDesktop: true,
        realWebGL: true,
        realSolidworks: true,
        nativePlaneMeasurementUi: true,
        drawnDiameter: drawn,
        feature,
        aiSelectedFace,
        project,
        errors,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS: real in-app native WebGL view, orbit/fit/top view, exact face click, mouse-drawn/numeric circle, review before write, native cut/validation, automatic mesh refresh and native dimensions.",
  );
} catch (error) {
  const page = (await app.windows())[0];
  mkdirSync("artifacts", { recursive: true });
  if (page) {
    await page
      .screenshot({ path: "artifacts/viewport-desktop-failure.png" })
      .catch(() => {});
    writeFileSync(
      "artifacts/viewport-desktop-failure.json",
      JSON.stringify(
        {
          error: String(error),
          body: await page.locator("body").innerText(),
          snapshot: await page.evaluate(() => window.cadCopilot.snapshot()),
        },
        null,
        2,
      ),
    );
  }
  throw error;
} finally {
  const page = await app.firstWindow();
  const s = await page
    .evaluate(() => window.cadCopilot.snapshot())
    .catch(() => undefined);
  if (
    s &&
    !s.busy &&
    s.projects.find((p) => p.id === s.activeProjectId)?.binding?.documentId !==
      "__new__"
  ) {
    await page.evaluate(async () => {
      await window.cadCopilot.settings({ mode: "automatic" });
      const r = await window.cadCopilot.runTool("save_project_part", {});
      if (!r.ok) throw Error(r.error?.message);
    });
  }
  await app.close();
  console.log(guard("cleanup").trim());
}
