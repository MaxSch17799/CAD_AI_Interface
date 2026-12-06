// Real Codex + desktop + SOLIDWORKS acceptance. Only synthetic new parts.
import { _electron as electron } from "@playwright/test";
import electronPath from "electron";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const env = {
  ...process.env,
  CAD_COPILOT_DATA_DIR: mkdtempSync(join(tmpdir(), "cad-sw-chat-")),
};
delete env.ELECTRON_RUN_AS_NODE;
const app = await electron.launch({
  executablePath: electronPath,
  args: ["."],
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
  await page
    .getByRole("combobox", { name: "CAD document" })
    .selectOption("__new__");
  await page.locator(".privacy input").click();
  await page.waitForFunction(
    () => document.querySelector(".privacy input")?.checked === true,
  );
  await page
    .getByRole("textbox", { name: "Engineering instruction" })
    .fill(
      "Create a dice cube in a new SOLIDWORKS part. Use a 20 mm cube, R1.5 outer edges, 21 circular recessed pips of diameter 3 mm and depth 0.8 mm distributed as one to six across all six faces so opposite faces sum to seven. Apply small 0.15 mm chamfers to the pip edges. Cylindrical recesses are acceptable. Show the plan and use one complete build_part call, save the native model and check it.",
    );
  await page.getByRole("button", { name: "Send instruction" }).click();
  const approvals = [];
  const start = Date.now();
  while (true) {
    const state = await page.evaluate(() => window.cadCopilot.snapshot());
    const project = state.projects.find((p) => p.id === state.activeProjectId);
    const approval = project.cadPlans?.find((p) => p.status === "pending");
    if (approval && !state.busy) {
      approvals.push(approval);
      console.log(
        "Reviewing live synthetic plan:",
        approval.operation,
        approval.arguments.steps?.length,
      );
      if (approval.operation !== "build_part")
        throw new Error("Unexpected write request: " + approval.operation);
      await page
        .getByRole("button", { name: "Approve plan", exact: true })
        .click();
      continue;
    }
    if (!state.busy && project.messages.length) break;
    if (Date.now() - start > 1200000) throw new Error("Full chat timed out.");
    await page.waitForTimeout(500);
  }
  const final = await page.evaluate(() => window.cadCopilot.snapshot());
  const project = final.projects.find((p) => p.id === final.activeProjectId);
  const build = project.operations.find(
    (o) => o.operation === "build_part" && o.result.ok,
  );
  if (!build || !build.result.data.validation.passed || approvals.length !== 1)
    throw new Error(
      "Native build/validation or single-approval acceptance failed: " +
        JSON.stringify(project.messages),
    );
  const geometry = await page.evaluate(() =>
    window.cadCopilot.runTool("inspect_geometry", { kind: "faces" }),
  );
  if (!geometry.ok) throw new Error("Independent native face query failed.");
  mkdirSync("artifacts", { recursive: true });
  await page.screenshot({ path: "artifacts/solidworks-chat-live.png" });
  writeFileSync(
    "artifacts/solidworks-chat-live.json",
    JSON.stringify(
      {
        passed: true,
        realCodex: true,
        realDesktop: true,
        realSolidworks: true,
        approvals,
        project,
        geometry,
        errors,
      },
      null,
      2,
    ),
  );
  if (errors.length) throw new Error(errors.join("\n"));
  console.log(
    "PASS: full Codex desktop chat built and saved a native SOLIDWORKS dice with one concrete plan approval and native checks.",
  );
} catch (error) {
  const page = (await app.windows())[0];
  mkdirSync("artifacts", { recursive: true });
  if (page) {
    await page
      .screenshot({ path: "artifacts/solidworks-chat-failure.png" })
      .catch(() => {});
    writeFileSync(
      "artifacts/solidworks-chat-failure.json",
      JSON.stringify(
        {
          error: String(error),
          snapshot: await page.evaluate(() => window.cadCopilot.snapshot()),
          body: await page.locator("body").innerText(),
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
