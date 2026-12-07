// Real renderer/preload regression; synthetic long workflow, no AI or CAD writes.
import { _electron as electron, expect } from "@playwright/test";
import electronPath from "electron";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const env = {
  ...process.env,
  CAD_COPILOT_DATA_DIR: mkdtempSync(join(tmpdir(), "cad-chat-overflow-")),
};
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
    .getByRole("textbox", { name: "Engineering instruction" })
    .waitFor();
  const fixture = await page.evaluate(() => window.cadCopilot.diagnose());
  const p = fixture.projects.find((p) => p.id === fixture.activeProjectId);
  p.binding = { sessionId: "solidworks:fixture", documentId: "__new__" };
  p.messages = Array.from({ length: 12 }, (_, i) => ({
    id: `m${i}`,
    role: i % 2 ? "assistant" : "user",
    text: `Engineering discussion ${i}\n\n${"Review this geometric requirement. ".repeat(12)}`,
    createdAt: new Date().toISOString(),
  }));
  const stages = Array.from({ length: 8 }, (_, i) => ({
    title: `Stage ${i + 1}: panels, grille and side ports`,
    operation: i ? "modify_part" : "build_part",
    arguments: {
      steps: Array.from({ length: 12 }, (_, j) => ({
        action: "box",
        name: `Feature${i}_${j}`,
        width: 100,
        height: 80,
        depth: 5,
      })),
    },
    checks: {
      bodyCount: 1,
      volumeMm3: { expected: 3956703.292, tolerance: 10000 },
      sizeMm: { expected: [1600, 600, 100], tolerance: 0.1 },
    },
  }));
  p.cadWorkflows = Array.from({ length: 3 }, (_, i) => ({
    id: `w${i}`,
    spec: {
      summary: `Long engineering workflow ${i}`,
      pauseBetweenStages: true,
      stages,
    },
    binding: p.binding,
    sha256: "fixture",
    createdAt: new Date().toISOString(),
    status: i === 2 ? "paused" : "completed",
    stages: stages.map((_, n) =>
      n < 3 || i !== 2
        ? {
            status: "verified",
            write: { ok: true },
            save: { ok: true },
            checks: [
              {
                requirement: "Whole-part volume (mm³)",
                status: "passed",
                measured: 3956703.292,
                method: "fixture",
              },
            ],
          }
        : { status: "unstarted" },
    ),
  }));
  fixture.busy = true;
  fixture.task = {
    id: "local-stage",
    projectId: p.id,
    kind: "cad",
    label: "Stage 3/8: Top grille and side ports",
    startedAt: new Date().toISOString(),
    stopping: false,
  };
  const emit = (state) =>
    app.evaluate(
      ({ BrowserWindow }, snapshot) =>
        BrowserWindow.getAllWindows()[0].webContents.send("app:event", {
          type: "snapshot",
          snapshot,
        }),
      state,
    );
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler("agent:send");
    ipcMain.handle("agent:send", () => {
      throw Error("Overflow fixture must never send a prompt.");
    });
  });
  await emit(fixture);
  await expect(
    page.getByRole("region", { name: "CAD stage workflow" }),
  ).toHaveCount(3);
  const input = page.getByRole("textbox", { name: "Engineering instruction" });
  const initialBounds = await input.evaluate((e) => ({
    bottom: e.getBoundingClientRect().bottom,
    viewport: innerHeight,
    rootScroll: document.querySelector(".app").scrollTop,
  }));
  console.log("Initial composer bounds:", JSON.stringify(initialBounds));
  assert.ok(
    initialBounds.bottom <= initialBounds.viewport,
    "Long workflows pushed the composer outside the viewport.",
  );
  await input.fill("Retained draft while native modelling is busy.");
  await app.evaluate(({ ipcMain, BrowserWindow }) => {
    globalThis.voiceFixture = { calls: 0, focused: false };
    ipcMain.removeHandler("input:voice-typing");
    ipcMain.handle("input:voice-typing", async () => {
      globalThis.voiceFixture.calls++;
      globalThis.voiceFixture.focused =
        await BrowserWindow.getAllWindows()[0].webContents.executeJavaScript(
          `document.activeElement?.getAttribute('aria-label') === 'Engineering instruction'`,
        );
    });
  });
  await page
    .getByRole("button", { name: "Dictate with Windows voice typing" })
    .click();
  await expect(page.locator(".voice-hint")).toContainText("review your draft");
  assert.deepEqual(await app.evaluate(() => globalThis.voiceFixture), {
    calls: 1,
    focused: true,
  });
  assert.equal(
    await input.inputValue(),
    "Retained draft while native modelling is busy.",
  );
  const sizes = [
    [1100, 720, 1],
    [800, 600, 1],
    [520, 600, 1],
    [1100, 720, 1.5],
    [1100, 720, 2],
  ];
  const measurements = [];
  for (const [width, height, zoom] of sizes) {
    await app.evaluate(
      ({ BrowserWindow }, { width, height, zoom }) => {
        const w = BrowserWindow.getAllWindows()[0];
        w.setSize(width, height);
        w.webContents.setZoomFactor(zoom);
      },
      { width, height, zoom },
    );
    await expect(input).toBeInViewport({ ratio: 1 });
    assert.equal(
      await page.locator(".app").evaluate((e) => e.scrollTop),
      0,
      "The app shell must never scroll out of view.",
    );
    await expect(
      page.getByRole("button", { name: "Stop task", exact: true }),
    ).toBeInViewport({ ratio: 1 });
    const metrics = await page.locator(".chat-scroll").evaluate((e) => {
      e.scrollTop = e.scrollHeight;
      return {
        paneHeight: e.clientHeight,
        contentHeight: e.scrollHeight,
        scrollTop: e.scrollTop,
      };
    });
    console.log("Layout:", JSON.stringify({ width, height, zoom, ...metrics }));
    assert.ok(
      metrics.paneHeight > 0 &&
        metrics.scrollTop > 0 &&
        metrics.contentHeight > metrics.paneHeight,
    );
    await input.focus();
    await input.press("Enter");
    assert.equal(
      await input.inputValue(),
      "Retained draft while native modelling is busy.",
    );
    measurements.push({ width, height, zoom, ...metrics });
  }
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows()[0];
    w.webContents.setZoomFactor(1);
    w.setSize(1100, 720);
  });
  await page.locator(".chat-scroll").evaluate((e) => {
    e.scrollTop = 100;
  });
  fixture.projects[0].messages.at(-1).text +=
    " Stream update while reviewing earlier work.";
  await emit(fixture);
  await expect
    .poll(() => page.locator(".chat-scroll").evaluate((e) => e.scrollTop))
    .toBeLessThan(150);
  fixture.busy = false;
  fixture.task = undefined;
  await emit(fixture);
  const last = page.getByRole("region", { name: "CAD stage workflow" }).last();
  await last
    .locator("details")
    .first()
    .evaluate((e) => (e.open = true));
  await expect(
    last.getByRole("button", { name: "Continue with stage 4" }),
  ).toBeEnabled();
  await last
    .getByRole("button", { name: "Continue with stage 4" })
    .scrollIntoViewIfNeeded();
  await expect(input).toBeInViewport({ ratio: 1 });
  await page.getByRole("button", { name: "Model & chat", exact: true }).click();
  await page.getByRole("button", { name: "Focus model", exact: true }).click();
  await expect(input).toBeInViewport({ ratio: 1 });
  await page
    .getByRole("button", { name: "Show conversation", exact: true })
    .click();
  await page.getByRole("button", { name: "Conversation", exact: true }).click();
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler("input:voice-typing");
    ipcMain.handle("input:voice-typing", () => {
      throw Error("Synthetic launch failure");
    });
  });
  await page
    .getByRole("button", { name: "Dictate with Windows voice typing" })
    .click();
  await expect(page.locator(".voice-hint")).toContainText("press Win+H");
  assert.equal(
    await input.inputValue(),
    "Retained draft while native modelling is busy.",
  );
  mkdirSync("artifacts", { recursive: true });
  await page.screenshot({ path: "artifacts/chat-overflow.png" });
  assert.deepEqual(errors, []);
  writeFileSync(
    "artifacts/chat-overflow.json",
    JSON.stringify(
      { passed: true, measurements, errors, geometryWrites: 0, aiPrompts: 0 },
      null,
      2,
    ),
  );
  console.log(
    "PASS: long workflows scroll; composer/Stop remain visible at minimum sizes and zoom; draft and reader position retained.",
  );
} finally {
  await app.close();
}
