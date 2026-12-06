// Real desktop chat + Plan first approval + Codex + FreeCAD test on scratch geometry.
import { _electron as electron } from "@playwright/test";
import electronPath from "electron";
import { readFileSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const config = JSON.parse(
  readFileSync(".cad-copilot/live-test.json", "utf8").replace(/^\uFEFF/, ""),
);
const directory = mkdtempSync(join(tmpdir(), "cad-chat-live-"));
const env = { ...process.env, CAD_COPILOT_DATA_DIR: directory };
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
  page.on("pageerror", (error) => {
    errors.push(String(error));
    console.log("Renderer error: " + String(error));
  });
  page.on("console", (message) => {
    if (message.type() === "error")
      console.log("Renderer console: " + message.text());
  });
  await page.getByText("Let’s build something precise.").waitFor();
  await page.evaluate(
    (token) => window.cadCopilot.settings({ freecadToken: token }),
    config.token,
  );
  const state = await page.evaluate(() => window.cadCopilot.diagnose());
  const cad = state.diagnostics.sessions.find(
    (s) => s.program === "freecad" && s.ready,
  );
  if (!cad) throw new Error("No live FreeCAD");
  await page.evaluate((binding) => window.cadCopilot.bind(binding), {
    sessionId: cad.id,
    documentId: "__new__",
  });
  await page.locator(".privacy input").click();
  await page.waitForFunction(
    () => document.querySelector(".privacy input")?.checked === true,
  );
  const approvals = [];
  async function completeTurn() {
    const start = Date.now();
    for (;;) {
      const state = await page.evaluate(() => window.cadCopilot.snapshot());
      const project = state.projects.find(
        (p) => p.id === state.activeProjectId,
      );
      const a = project.cadPlans?.find((p) => p.status === "pending");
      if (a && !state.busy) {
        approvals.push(a);
        console.log(`Approving synthetic benchmark: ${a.operation}`);
        await page
          .getByRole("button", { name: "Approve plan", exact: true })
          .click();
        continue;
      }
      if (!state.busy && state.projects[0].messages.length) break;
      if (Date.now() - start > 240000)
        throw new Error("Desktop chat turn timed out");
      await page.waitForTimeout(500);
    }
  }
  await page.getByRole("button", { name: "Build the reference plate" }).click();
  await page.getByRole("button", { name: "Send instruction" }).click();
  await completeTurn();
  await page
    .getByRole("textbox", { name: "Engineering instruction" })
    .fill(
      "Export the selected validated plate as a new STEP file in this project. Propose the export using the review buttons.",
    );
  await page.getByRole("button", { name: "Send instruction" }).click();
  await completeTurn();
  let state1 = await page.evaluate(() => window.cadCopilot.snapshot());
  let project1 = state1.projects.find((p) => p.id === state1.activeProjectId);
  if (
    !project1.operations.some(
      (o) => o.operation === "create_mounting_plate" && o.result.ok,
    ) ||
    !project1.operations.some(
      (o) => o.operation === "export_step" && o.result.ok,
    )
  )
    throw new Error("Desktop did not create/export native plate");
  await page
    .getByRole("textbox", { name: "Engineering instruction" })
    .fill(
      "Increase the plate length to 120 mm while maintaining original hole offsets, width, thickness, hole diameter and corner radius. Validate the rebuilt result and export a new STEP file.",
    );
  await page.getByRole("button", { name: "Send instruction" }).click();
  await completeTurn();
  const final = await page.evaluate(() => window.cadCopilot.snapshot());
  const project = final.projects.find((p) => p.id === final.activeProjectId);
  const modified = project.operations.find(
    (o) => o.operation === "set_plate_length" && o.result.ok,
  );
  if (
    !modified ||
    modified.result.data?.parameters?.length !== 120 ||
    !modified.result.data?.validation?.passed
  )
    throw new Error("Desktop modification validation failed");
  if (approvals.length < 3)
    throw new Error("Write approval flow not exercised");
  if (errors.length) throw new Error(errors.join("\n"));
  await page.screenshot({ path: "artifacts/desktop-chat-live.png" });
  writeFileSync(
    "artifacts/desktop-chat-live.json",
    JSON.stringify(
      {
        passed: true,
        realDesktop: true,
        realCodex: true,
        realFreeCAD: true,
        permissionMode: "plan",
        approvals: approvals.map((a) => ({
          operation: a.operation,
          binding: a.binding,
        })),
        project,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS: real desktop chat, Plan first approvals, Codex, native FreeCAD modelling, follow-up, validation and STEP exports.",
  );
} catch (error) {
  const page = (await app.windows())[0];
  if (page) {
    await page
      .screenshot({ path: "artifacts/desktop-chat-failure.png" })
      .catch(() => {});
    writeFileSync(
      "artifacts/desktop-chat-failure.json",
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
  await app.close();
}
