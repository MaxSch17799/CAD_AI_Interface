import { createServer } from "vite";
import { _electron as electron } from "@playwright/test";
import electronPath from "electron";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const server = await createServer();
await server.listen();
let app;
try {
  const env = {
    ...process.env,
    CAD_COPILOT_DEV: "1",
    CAD_COPILOT_DATA_DIR: mkdtempSync(join(tmpdir(), "cad-dev-test-")),
  };
  delete env.ELECTRON_RUN_AS_NODE;
  app = await electron.launch({
    executablePath: electronPath,
    args: ["."],
    env,
    timeout: 30000,
  });
  const page = await app.firstWindow();
  page.on("console", (m) => {
    if (m.type() === "error") console.log(m.text());
  });
  await page
    .getByText("Let’s build something precise.")
    .waitFor({ timeout: 10000 });
  console.log("PASS: Vite development desktop starts and renders.");
} finally {
  await app?.close();
  await server.close();
}
