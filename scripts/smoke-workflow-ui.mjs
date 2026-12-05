import { _electron as electron } from "@playwright/test";
import electronPath from "electron";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const env = {
  ...process.env,
  CAD_COPILOT_DATA_DIR: mkdtempSync(join(tmpdir(), "cad-workflow-ui-")),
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
  await page.getByRole("button", { name: "New project", exact: true }).click();
  await page.getByRole("textbox", { name: "Project name" }).fill("Dice design");
  await page
    .getByRole("button", { name: "Create project", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Work in SOLIDWORKS", exact: true })
    .click();
  await page
    .locator(".target-summary")
    .getByText(/SOLIDWORKS.*New part/)
    .waitFor();
  await page.getByRole("button", { name: "Manage current project" }).click();
  await page
    .getByRole("textbox", { name: "Project name" })
    .fill("Dice iteration A");
  await page.getByRole("button", { name: "Save name", exact: true }).click();
  await page
    .getByRole("heading", { name: "Dice iteration A", exact: true })
    .waitFor();
  await page.getByRole("button", { name: "Manage current project" }).click();
  await page
    .getByRole("button", { name: "Archive project", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Archived projects", exact: true })
    .click();
  await page
    .locator(".project-list .project")
    .filter({ hasText: "Dice iteration A" })
    .click();
  if (
    !(await page
      .getByRole("textbox", { name: "Engineering instruction" })
      .isDisabled())
  )
    throw new Error("Archived project is editable.");
  await page.getByRole("button", { name: "Manage current project" }).click();
  await page
    .getByRole("button", { name: "Restore project", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Dice iteration A", exact: true })
    .waitFor();
  const state = await page.evaluate(() => window.cadCopilot.snapshot());
  const project = state.projects.find((p) => p.id === state.activeProjectId);
  if (
    project.archivedAt ||
    project.cloudAllowed ||
    !project.binding?.sessionId.startsWith("solidworks:")
  )
    throw new Error("Restore changed project context or cloud consent.");
  const fixture = structuredClone(state);
  fixture.projects.find((p) => p.id === fixture.activeProjectId).messages = [
    {
      id: "safe-markdown",
      role: "assistant",
      text: "Checking the selected part.\n\n**Native result**\n\n<script>window.unsafe=1</script>![remote](https://example.invalid/image.png)",
      createdAt: new Date().toISOString(),
    },
  ];
  await app.evaluate(
    ({ BrowserWindow }, snapshot) =>
      BrowserWindow.getAllWindows()[0].webContents.send("app:event", {
        type: "snapshot",
        snapshot,
      }),
    fixture,
  );
  await page
    .locator(".prose strong")
    .getByText("Native result", { exact: true })
    .waitFor();
  if (await page.locator(".prose script,.prose img").count())
    throw new Error("Unsafe rich text elements rendered.");
  mkdirSync("artifacts", { recursive: true });
  await page.screenshot({ path: "artifacts/workflow-ui.png" });
  if (errors.length) throw new Error(errors.join("\n"));
  writeFileSync(
    "artifacts/workflow-ui.json",
    JSON.stringify(
      { passed: true, realElectron: true, project, errors },
      null,
      2,
    ),
  );
  console.log(
    "PASS: clickable CAD target, project create/rename/archive/restore, archived read-only state, consent preservation, target summary and safe Markdown rendering.",
  );
} catch (error) {
  const page = (await app.windows())[0];
  mkdirSync("artifacts", { recursive: true });
  if (page)
    await page
      .screenshot({ path: "artifacts/workflow-ui-failure.png" })
      .catch(() => {});
  throw error;
} finally {
  await app.close();
}
