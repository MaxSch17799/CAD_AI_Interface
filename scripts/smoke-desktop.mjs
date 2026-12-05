import { _electron as electron } from "@playwright/test";
import electronPath from "electron";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
const directory = mkdtempSync(join(tmpdir(), "cad-desktop-test-"));
const env = { ...process.env, CAD_COPILOT_DATA_DIR: directory };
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
  await page.getByText("Let’s build something precise.").waitFor();
  await page.getByRole("button", { name: "Build the reference plate" }).click();
  await page
    .getByRole("textbox", { name: "Engineering instruction" })
    .inputValue()
    .then((v) => {
      if (!v.includes("100 mm"))
        throw new Error("Benchmark prompt not populated.");
    });
  const secure = await page.evaluate(() => ({
    node: typeof window.require,
    bridge: typeof window.cadCopilot?.snapshot,
  }));
  if (secure.node !== "undefined" || secure.bridge !== "function")
    throw new Error("Renderer security boundary failed.");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Light", exact: true }).click();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.waitForFunction(
    () => document.documentElement.dataset.theme === "light",
  );
  mkdirSync("artifacts", { recursive: true });
  await page.screenshot({ path: "artifacts/desktop-light.png" });
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Dark", exact: true }).click();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.waitForFunction(
    () => document.documentElement.dataset.theme === "dark",
  );
  await page.screenshot({ path: "artifacts/desktop-dark.png" });
  if (errors.length) throw new Error(errors.join("\n"));
  writeFileSync(
    "artifacts/desktop-smoke.json",
    JSON.stringify(
      { passed: true, realElectron: true, secure, errors, userData: directory },
      null,
      2,
    ),
  );
  console.log(
    "PASS: real Electron startup, isolated preload, benchmark prompt, dark/light settings and screenshots.",
  );
} finally {
  await app.close();
}
