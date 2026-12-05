import { _electron as electron } from "@playwright/test";
import electronPath from "electron";
import { readFileSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const config = JSON.parse(
  readFileSync(".cad-copilot/live-test.json", "utf8").replace(/^\uFEFF/, ""),
);
const env = {
  ...process.env,
  CAD_COPILOT_DATA_DIR: mkdtempSync(join(tmpdir(), "cad-approval-test-")),
};
delete env.ELECTRON_RUN_AS_NODE;
const app = await electron.launch({
  executablePath: electronPath,
  args: ["."],
  env,
  timeout: 30000,
});
let pending;
try {
  const page = await app.firstWindow();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.getByText("Let’s build something precise.").waitFor();
  await page.evaluate(
    (token) => window.cadCopilot.settings({ freecadToken: token }),
    config.token,
  );
  const state = await page.evaluate(() => window.cadCopilot.diagnose());
  const cad = state.diagnostics.sessions.find(
    (s) => s.program === "freecad" && s.ready,
  );
  await page.evaluate((binding) => window.cadCopilot.bind(binding), {
    sessionId: cad.id,
    documentId: "__new__",
  });
  pending = page
    .evaluate(() =>
      window.cadCopilot.runTool("create_mounting_plate", {
        length: 100,
        width: 80,
        thickness: 5,
        holeDiameter: 5.5,
        holeOffset: 10,
        cornerRadius: 5,
      }),
    )
    .then(
      (value) => ({ value }),
      (error) => ({ error: String(error) }),
    );
  await page
    .getByRole("button", { name: "Approve once", exact: true })
    .waitFor({ state: "visible", timeout: 10000 });
  await page.getByRole("button", { name: "Approve once", exact: true }).click();
  const outcome = await pending;
  if (!outcome.value?.ok) throw new Error(JSON.stringify(outcome));
  if (errors.length) throw new Error(errors.join("\n"));
  console.log(
    "PASS: actual Plan first approval rendered and admitted a native operation exactly once.",
  );
} catch (error) {
  const page = (await app.windows())[0];
  if (page) {
    await page
      .screenshot({ path: "artifacts/approval-failure.png" })
      .catch(() => {});
    writeFileSync(
      "artifacts/approval-failure.json",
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
  await pending;
}
