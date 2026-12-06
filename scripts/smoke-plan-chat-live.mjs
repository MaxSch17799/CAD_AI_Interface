// Real Codex + Electron + SOLIDWORKS. Only synthetic new native parts.
import { _electron as electron } from "@playwright/test";
import electronPath from "electron";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const env = {
  ...process.env,
  CAD_COPILOT_DATA_DIR: mkdtempSync(join(tmpdir(), "cad-plan-chat-live-")),
};
delete env.ELECTRON_RUN_AS_NODE;
if (process.env.CAD_COPILOT_MINIMAL_PATH === "1") {
  for (const key of Object.keys(env))
    if (key.toLowerCase() === "path") delete env[key];
  env.PATH =
    join(process.env.SystemRoot, "System32") + ";" + process.env.SystemRoot;
}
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
  await page.waitForFunction(async () => {
    const s = await window.cadCopilot.snapshot();
    return (
      s.diagnostics.providers.some((p) => p.authenticated) &&
      s.projects.find((p) => p.id === s.activeProjectId)?.binding
        ?.documentId === "__new__"
    );
  });
  await page.locator(".privacy input").click();
  await page.waitForFunction(
    () => document.querySelector(".privacy input")?.checked === true,
  );
  const instruction = page.getByRole("textbox", {
    name: "Engineering instruction",
  });
  await instruction.fill(
    "Create a simple 20 x 20 x 10 mm block in a new SOLIDWORKS part, with R1 outer edges. Propose the exact native feature plan using the app review buttons before creating anything.",
  );
  await page
    .getByRole("button", { name: "Send instruction", exact: true })
    .click();
  const pending = async (previous) => {
    const start = Date.now();
    while (Date.now() - start < 300000) {
      const state = await page.evaluate(() => window.cadCopilot.snapshot());
      const p = state.projects.find((p) => p.id === state.activeProjectId);
      const plan = p.cadPlans?.find(
        (plan) => plan.status === "pending" && plan.id !== previous,
      );
      if (plan && !state.busy) return { state, p, plan };
      if (!state.busy && p.messages.at(-1)?.text.includes("Task stopped:"))
        throw new Error(p.messages.at(-1).text);
      await page.waitForTimeout(300);
    }
    throw new Error("Reviewable plan did not arrive.");
  };
  const first = await pending();
  assert.equal(
    first.p.operations.filter((o) => o.operation === "build_part").length,
    0,
  );
  await page
    .getByRole("button", { name: "Request changes", exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "Changes to this plan" })
    .fill("Make the width 30 mm; keep height 20 mm, depth 10 mm and R1 edges.");
  await page
    .getByRole("button", { name: "Submit changes", exact: true })
    .click();
  const revised = await pending(first.plan.id);
  assert.equal(
    revised.p.cadPlans.find((p) => p.id === first.plan.id).status,
    "changes_requested",
  );
  assert.equal(
    revised.p.operations.filter((o) => o.operation === "build_part").length,
    0,
  );
  mkdirSync("artifacts", { recursive: true });
  await page.screenshot({ path: "artifacts/plan-chat-review-live.png" });
  await page.getByRole("button", { name: "Approve plan", exact: true }).click();
  await page.getByRole("status", { name: "Task activity" }).waitFor();
  await page.screenshot({ path: "artifacts/plan-chat-working-live.png" });
  const start = Date.now();
  let final, project;
  while (Date.now() - start < 600000) {
    final = await page.evaluate(() => window.cadCopilot.snapshot());
    project = final.projects.find((p) => p.id === final.activeProjectId);
    if (
      !final.busy &&
      project.cadPlans.find((p) => p.id === revised.plan.id)?.status !==
        "pending"
    )
      break;
    await page.waitForTimeout(500);
  }
  const plan = project.cadPlans.find((p) => p.id === revised.plan.id);
  assert.equal(plan.status, "completed", JSON.stringify(plan));
  const builds = project.operations.filter((o) => o.operation === "build_part");
  assert.equal(builds.length, 1);
  assert.equal(builds[0].result.ok, true);
  const data = builds[0].result.data;
  assert.equal(data.validation.passed, true);
  assert.deepEqual(data.massProperties.bounding_box_mm.size_mm, [30, 20, 10]);
  await page
    .locator(".cad-canvas-host[data-snapshot]")
    .waitFor({ timeout: 180000 });
  await page
    .getByRole("button", { name: "Refresh saved parts", exact: true })
    .click();
  await page.locator(".project-native-files .checkpoint").first().waitFor();
  await page.screenshot({ path: "artifacts/plan-chat-live.png" });
  assert.deepEqual(errors, []);
  writeFileSync(
    "artifacts/plan-chat-live.json",
    JSON.stringify(
      {
        passed: true,
        realCodex: true,
        realDesktop: true,
        realSolidworks: true,
        minimalDesktopPath: process.env.CAD_COPILOT_MINIMAL_PATH === "1",
        proposalWithoutWrites: true,
        changesBeforeExecution: true,
        exactlyOneBuild: true,
        project,
        errors,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS: real Codex proposes a stored plan, pauses for buttons, revises before writes, then one approval creates the exact 30 x 20 x 10 native part with checks and saved project library.",
  );
} catch (error) {
  const page = (await app.windows())[0];
  mkdirSync("artifacts", { recursive: true });
  if (page) {
    await page
      .screenshot({ path: "artifacts/plan-chat-failure.png" })
      .catch(() => {});
    writeFileSync(
      "artifacts/plan-chat-failure.json",
      JSON.stringify(
        {
          error: String(error),
          snapshot: await page.evaluate(() => window.cadCopilot.snapshot()),
        },
        null,
        2,
      ),
    );
  }
  throw error;
} finally {
  await app.close();
}
