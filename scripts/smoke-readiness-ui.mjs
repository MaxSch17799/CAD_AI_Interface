// Actual Codex discovery without terminal PATH; renderer-only send/error fixtures never run CAD writes.
import { _electron as electron, expect } from "@playwright/test";
import electronPath from "electron";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const directory = mkdtempSync(join(tmpdir(), "cad-ready-ui-")),
  env = { ...process.env, CAD_COPILOT_DATA_DIR: directory };
delete env.ELECTRON_RUN_AS_NODE;
for (const key of Object.keys(env))
  if (key.toLowerCase() === "path") delete env[key];
env.PATH =
  join(process.env.SystemRoot, "System32") + ";" + process.env.SystemRoot;
let app;
const launch = () =>
  electron.launch({
    executablePath: process.env.CAD_COPILOT_PACKAGED_EXE || electronPath,
    args: process.env.CAD_COPILOT_PACKAGED_EXE ? [] : ["."],
    env,
    timeout: 30000,
  });
try {
  app = await launch();
  let page = await app.firstWindow();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page
    .getByRole("button", { name: "Work in SOLIDWORKS", exact: true })
    .click();
  await expect(page.getByTestId("prompt-readiness")).toContainText(
    "Enable cloud processing",
  );
  await page.locator(".privacy input").click();
  const input = page.getByRole("textbox", { name: "Engineering instruction" }),
    send = page.getByRole("button", { name: "Send instruction", exact: true });
  await input.fill("Read my selected native part");
  await expect(send).toBeEnabled({ timeout: 60000 });
  const real = await page.evaluate(() => window.cadCopilot.snapshot()),
    provider = real.diagnostics.providers.find((p) => p.id === "codex");
  assert.ok(
    provider.authenticated && provider.executable,
    "Real Codex handshake/discovery required",
  );
  const failed = structuredClone(real);
  failed.diagnostics.providers.find((p) => p.id === "codex").authenticated =
    false;
  failed.diagnostics.providers.find((p) => p.id === "codex").detail =
    "Cannot start Codex fixture";
  await app.evaluate(
    ({ BrowserWindow }, snapshot) =>
      BrowserWindow.getAllWindows()[0].webContents.send("app:event", {
        type: "snapshot",
        snapshot,
      }),
    failed,
  );
  await expect(send).toBeDisabled();
  await expect(page.getByTestId("prompt-readiness")).toContainText(
    "Cannot start Codex fixture",
  );
  await page
    .getByRole("button", { name: "Retry AI connection", exact: true })
    .click();
  await expect(send).toBeEnabled({ timeout: 60000 });
  await page.locator(".privacy input").click();
  await expect(send).toBeDisabled();
  await page.locator(".privacy input").click();
  await expect(send).toBeEnabled();
  await app.evaluate(({ ipcMain }) => {
    globalThis.readySent = [];
    ipcMain.removeHandler("agent:send");
    ipcMain.handle("agent:send", (_event, text) =>
      globalThis.readySent.push(text),
    );
  });
  await send.click();
  await expect(input).toHaveValue("");
  assert.deepEqual(await app.evaluate(() => globalThis.readySent), [
    "Read my selected native part",
  ]);
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler("agent:send");
    ipcMain.handle("agent:send", () => {
      throw new Error("Synthetic preflight rejection");
    });
  });
  await input.fill("Retain this failed submission");
  await send.click();
  await expect(input).toHaveValue("Retain this failed submission");
  await expect(page.locator(".error")).toContainText(
    "Synthetic preflight rejection",
  );
  await input.fill("Local unsent draft survives restart");
  await app.close();
  app = await launch();
  page = await app.firstWindow();
  await expect(
    page.getByRole("textbox", { name: "Engineering instruction" }),
  ).toHaveValue("Local unsent draft survives restart");
  assert.deepEqual(errors, []);
  mkdirSync("artifacts", { recursive: true });
  await page.screenshot({ path: "artifacts/readiness-ui.png" });
  writeFileSync(
    "artifacts/readiness-ui.json",
    JSON.stringify(
      {
        passed: true,
        realCodexHandshake: true,
        minimalDesktopPath: true,
        executable: provider.executable,
        rendererSendFixture: true,
        retryRecovered: true,
        consentImmediatelyRecomputed: true,
        failedDraftPreserved: true,
        draftSurvivedRestart: true,
        errors,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS: desktop PATH Codex discovery, explicit Send blocker/retry, consent readiness, send click, failed-submit draft and restart draft preservation.",
  );
} finally {
  await app?.close();
}
