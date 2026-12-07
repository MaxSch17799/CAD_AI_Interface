// Real WebGL/native overview pick, right-click reference and annotated image delivery.
import { _electron as electron, expect } from "@playwright/test";
import electronPath from "electron";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
const directory = resolve("artifacts", `staged-ui-markup-${randomUUID()}`);
mkdirSync(directory, { recursive: true });
const preservation = resolve("artifacts/markup-ui-preservation.json");
const python = join(
  process.env.LOCALAPPDATA,
  "CAD Copilot/runtimes/solidworks/Scripts/python.exe",
);
const guard = (mode) =>
  execFileSync(python, ["scripts/stage-native-guard.py", mode, preservation], {
    encoding: "utf8",
    windowsHide: true,
  });
guard("capture");
const env = { ...process.env, CAD_COPILOT_DATA_DIR: directory };
delete env.ELECTRON_RUN_AS_NODE;
const app = await electron.launch({
  executablePath: process.env.CAD_COPILOT_PACKAGED_EXE || electronPath,
  args: process.env.CAD_COPILOT_PACKAGED_EXE ? [] : ["."],
  env,
  timeout: 30000,
});
let success = false;
try {
  const page = await app.firstWindow(),
    errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page
    .getByRole("textbox", { name: "Engineering instruction" })
    .waitFor();
  const initial = await page.evaluate(() => window.cadCopilot.diagnose());
  const session = initial.diagnostics.sessions.find(
    (s) => s.program === "solidworks" && s.ready,
  );
  assert.ok(session);
  await page.evaluate((b) => window.cadCopilot.bind(b), {
    sessionId: session.id,
    documentId: "__new__",
  });
  const build = page.evaluate(() =>
    window.cadCopilot.runTool("build_part", {
      name: "Staged_Qualification",
      steps: [
        { action: "box", name: "Base", width: 100, height: 80, depth: 5 },
        {
          action: "hole",
          name: "RaySeed",
          diameter: 0.4,
          face: "+z",
          center: [5, 5, 5],
          depth: 1,
        },
        {
          action: "linear_pattern",
          count: 80,
          spacing: 1,
          direction: "+x",
          feature: "RaySeed",
        },
      ],
    }),
  );
  await page.getByRole("button", { name: "Approve plan", exact: true }).click();
  const built = await build;
  assert.ok(built.ok, JSON.stringify(built));
  const state = JSON.parse(readFileSync(preservation, "utf8"));
  state.fixturePaths = [built.data.path];
  writeFileSync(preservation, JSON.stringify(state, null, 2));
  await page.getByRole("button", { name: "Model & chat", exact: true }).click();
  await page.locator(".preview-detail").waitFor({ timeout: 180000 });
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
  const at = async (button = "left", dx = 0, dy = 0) => {
    const b = await canvas.boundingBox();
    await page.mouse.click(b.x + b.width / 2 + dx, b.y + b.height / 2 + dy, {
      button,
    });
  };
  await at("right");
  const menu = page.getByRole("menu", { name: "Geometry actions" });
  await expect(menu).toBeVisible({ timeout: 120000 });
  await expect(
    menu.getByRole("menuitem", { name: "Sketch on this face", exact: true }),
  ).toBeEnabled();
  let snapshot = await page.evaluate(() => window.cadCopilot.snapshot()),
    p = snapshot.projects.find((p) => p.id === snapshot.activeProjectId);
  const top = p.operations
    .filter((o) => o.operation === "inspect_reference")
    .at(-1).result.data;
  assert.ok(top.reference.startsWith("face:") && top.frame.normal[2] > 0.99);
  await menu
    .getByRole("menuitem", { name: "Reference this face", exact: true })
    .click();
  await expect(page.getByLabel("Attached model views")).toBeVisible({
    timeout: 120000,
  });
  // Drawing creates no AI messages; remove only the unsent chip, retaining the immutable reference.
  await page
    .getByLabel("Attached model views")
    .getByRole("button", { name: /Remove/ })
    .click();
  await page.getByRole("button", { name: "Focus model", exact: true }).click();
  // A background context click must never reuse the previous face; right-drag remains pan.
  let background = await canvas.boundingBox();
  await page.mouse.click(
    background.x + background.width * 0.96,
    background.y + background.height * 0.08,
    { button: "right" },
  );
  await expect(menu).toBeVisible();
  assert.equal(
    await menu
      .getByRole("menuitem", { name: "Reference this face", exact: true })
      .count(),
    0,
  );
  await page.keyboard.press("Escape");
  await page.mouse.move(
    background.x + background.width * 0.5,
    background.y + background.height * 0.5,
  );
  await page.mouse.down({ button: "right" });
  await page.mouse.move(
    background.x + background.width * 0.5 + 40,
    background.y + background.height * 0.5,
    { steps: 8 },
  );
  await page.mouse.up({ button: "right" });
  await expect(menu).toBeHidden();
  await page.getByRole("button", { name: "Fit model", exact: true }).click();
  await page.getByRole("button", { name: "Top", exact: true }).click();
  await at("right");
  await expect(menu).toBeVisible({ timeout: 120000 });
  await menu
    .getByRole("menuitem", { name: "Zoom to face", exact: true })
    .click();
  await at("right");
  await expect(menu).toBeVisible({ timeout: 120000 });
  await menu
    .getByRole("menuitem", {
      name: "Draw instructions for this face",
      exact: true,
    })
    .click();
  const dialog = page.getByRole("dialog", { name: "Annotate model view" });
  await expect(dialog).toBeVisible();
  const drawing = page.getByLabel("Draw on captured model");
  await expect
    .poll(() => drawing.evaluate((e) => e.width))
    .toBeGreaterThan(300);
  const b = await drawing.boundingBox();
  await page.mouse.move(b.x + b.width * 0.2, b.y + b.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.6, b.y + b.height * 0.5, {
    steps: 10,
  });
  await page.mouse.up();
  await dialog.getByRole("button", { name: "Arrow", exact: true }).click();
  await page.mouse.move(b.x + b.width * 0.6, b.y + b.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.65, b.y + b.height * 0.65, {
    steps: 5,
  });
  await page.mouse.up();
  await dialog.getByRole("button", { name: "Text", exact: true }).click();
  await page.getByLabel("Markup label", { exact: true }).fill("KITE 73");
  await page.mouse.click(b.x + b.width * 0.15, b.y + b.height * 0.15);
  await page
    .getByLabel("Markup instruction", { exact: true })
    .fill(
      "Report the identifier printed in the attached picture, and the normal direction of the referenced native face. Inspect its reference if needed. No CAD changes.",
    );
  await page.screenshot({ path: "artifacts/model-markup-editor-live.png" });
  const imageBeforeResize = await drawing.evaluate((e) => e.toDataURL());
  for (const [width, height, zoom] of [
    [1100, 720, 1],
    [520, 600, 1],
    [1100, 720, 1.5],
    [1100, 720, 2],
  ]) {
    await app.evaluate(
      ({ BrowserWindow }, { width, height, zoom }) => {
        const w = BrowserWindow.getAllWindows()[0];
        w.webContents.setZoomFactor(zoom);
        w.setSize(width, height);
      },
      { width, height, zoom },
    );
    await dialog
      .getByRole("button", { name: "Attach to prompt", exact: true })
      .scrollIntoViewIfNeeded();
    const bounds = await dialog.evaluate((e) => ({
      top: e.getBoundingClientRect().top,
      bottom: e.getBoundingClientRect().bottom,
      height: innerHeight,
    }));
    assert.ok(
      bounds.top >= -1 && bounds.bottom <= bounds.height + 1,
      JSON.stringify({ width, height, zoom, ...bounds }),
    );
    assert.equal(
      await drawing.evaluate((e) => e.toDataURL()),
      imageBeforeResize,
      "Resize/zoom changed the captured marks",
    );
  }
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows()[0];
    w.webContents.setZoomFactor(1);
    w.setSize(1380, 920);
  });
  const overlayClear = await drawing.evaluate((e) => {
    const r = e.getBoundingClientRect();
    return (
      document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) ===
      e
    );
  });
  assert.ok(overlayClear, "A background banner is above the markup dialog");
  await dialog
    .getByRole("button", { name: "Attach to prompt", exact: true })
    .click();
  await expect(dialog).toBeHidden({ timeout: 120000 });
  await expect(page.getByLabel("Attached model views")).toBeVisible();
  snapshot = await page.evaluate(() => window.cadCopilot.snapshot());
  p = snapshot.projects.find((p) => p.id === snapshot.activeProjectId);
  assert.equal(p.messages.length, 0, "Reference/annotation must not start AI");
  assert.equal(
    p.operations.filter((o) => o.operation === "build_part").length,
    1,
  );
  assert.equal(
    p.operations.filter((o) =>
      ["modify_part", "sketch_face"].includes(o.operation),
    ).length,
    0,
  );
  await page.getByRole("checkbox", { name: /Allow this project/ }).click();
  await expect(
    page.getByRole("checkbox", { name: /Allow this project/ }),
  ).toBeChecked();
  if (process.env.CAD_COPILOT_MARKUP_AI === "1") {
    await page
      .getByRole("textbox", { name: "Engineering instruction" })
      .press("Enter");
    await page.waitForFunction(() => {
      const e = document.querySelector(
        '[aria-label="Engineering instruction"]',
      );
      return !!e && document.querySelectorAll(".message.assistant").length > 0;
    });
    const start = Date.now();
    do {
      snapshot = await page.evaluate(() => window.cadCopilot.snapshot());
      if (!snapshot.busy) break;
      if (Date.now() - start > 300000)
        throw Error("Image prompt did not finish");
      await page.waitForTimeout(300);
    } while (true);
    p = snapshot.projects.find((p) => p.id === snapshot.activeProjectId);
    const answer = p.messages.at(-1).text;
    assert.match(answer, /KITE\s*73/i);
    assert.ok(
      p.messages.find((m) => m.role === "user").attachments?.length === 1,
    );
    assert.equal(
      p.operations.filter((o) =>
        ["modify_part", "sketch_face"].includes(o.operation),
      ).length,
      0,
    );
  }
  await page.screenshot({ path: "artifacts/model-markup-attached-live.png" });
  assert.deepEqual(errors, []);
  writeFileSync(
    "artifacts/model-markup-live.json",
    JSON.stringify(
      {
        passed: true,
        overviewNativePicking: true,
        rightClick: true,
        localMarkupNoAI: true,
        actualImageInput: process.env.CAD_COPILOT_MARKUP_AI === "1",
        topReference: top.reference,
        errors,
      },
      null,
      2,
    ),
  );
  success = true;
  console.log(
    "PASS: native overview face, context menu, frozen freehand/arrow/text markup, explicit reference attachment" +
      (process.env.CAD_COPILOT_MARKUP_AI === "1"
        ? ", real Codex image input"
        : ""),
  );
} catch (e) {
  const page = await app.firstWindow();
  await page
    .screenshot({ path: "artifacts/model-markup-failure.png" })
    .catch(() => {});
  writeFileSync(
    "artifacts/model-markup-failure.txt",
    String(e) + "\n" + (await page.locator("body").innerText()),
  );
  throw e;
} finally {
  await app.close();
  console.log(guard("cleanup").trim());
}
