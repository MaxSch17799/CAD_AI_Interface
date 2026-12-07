import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  safeStorage,
  shell,
} from "electron";
import {
  existsSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  cpSync,
  statSync,
} from "node:fs";
import { join, resolve, basename } from "node:path";
import { publicUrl } from "./reference-network";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { Controller } from "./controller";
import { launchCad } from "./cad-launcher";
import { WindowsVoiceTyping } from "./windows-voice-typing";
import { markupInputSchema } from "./viewport-markup";
import { operationSchemas } from "../../../packages/core/src/tools";
import type {
  AppSettings,
  Operation,
} from "../../../packages/shared-types/src";
app.setName("CAD Copilot");
if (process.env.CAD_COPILOT_TEST_DIR && !app.isPackaged)
  app.setPath("userData", resolve(process.env.CAD_COPILOT_TEST_DIR));
if (process.env.CAD_COPILOT_DATA_DIR)
  app.setPath("userData", resolve(process.env.CAD_COPILOT_DATA_DIR));
let window: BrowserWindow;
let controller: Controller;
const dev = process.env.CAD_COPILOT_DEV === "1" && !app.isPackaged;
const resources = app.isPackaged
  ? join(process.resourcesPath, "bridges")
  : resolve("bridges");
const settingsSchema = z
  .object({
    theme: z.enum(["dark", "light"]).optional(),
    mode: z.enum(["ask", "plan", "automatic", "advanced"]).optional(),
    model: z.string().max(200).optional(),
    effort: z.string().max(30).optional(),
    provider: z.literal("codex").optional(),
    freecadUrl: z.string().max(300).optional(),
    freecadToken: z.string().max(512).optional(),
    codexPath: z.string().min(1).max(2048).optional(),
    alwaysOnTop: z.boolean().optional(),
    compact: z.boolean().optional(),
  })
  .strict();
async function start() {
  const directory = join(app.getPath("userData"), "workspace");
  const voiceTyping = new WindowsVoiceTyping(
    join(resources, "windows", "voice-typing.ps1"),
  );
  mkdirSync(directory, { recursive: true });
  const secretPath = join(app.getPath("userData"), "bridge-secret.bin");
  let token: string;
  if (existsSync(secretPath)) {
    if (!safeStorage.isEncryptionAvailable())
      throw new Error("Windows secure credential storage unavailable.");
    token = safeStorage.decryptString(readFileSync(secretPath));
  } else {
    if (!safeStorage.isEncryptionAvailable())
      throw new Error("Windows secure credential storage unavailable.");
    token = randomBytes(32).toString("hex");
    writeFileSync(secretPath, safeStorage.encryptString(token));
  }
  let bounds: { width: number; height: number; x?: number; y?: number } = {
    width: 1380,
    height: 920,
  };
  try {
    bounds = JSON.parse(readFileSync(join(directory, "window.json"), "utf8"));
  } catch {
    /* first launch */
  }
  window = new BrowserWindow({
    ...bounds,
    minWidth: 480,
    minHeight: 600,
    show: false,
    backgroundColor: "#111418",
    title: "CAD Copilot",
    webPreferences: {
      preload: join(__dirname, "../preload/index.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  window.webContents.session.setPermissionRequestHandler(
    (_contents, _permission, callback) => callback(false),
  );
  controller = new Controller(
    directory,
    resources,
    { freecadToken: token },
    (event) => {
      if (!window.isDestroyed()) window.webContents.send("app:event", event);
    },
  );
  window.setAlwaysOnTop(controller.snapshot().settings.alwaysOnTop);
  function handle(channel: string, fn: (...args: any[]) => unknown) {
    ipcMain.handle(channel, (event, ...args) => {
      if (
        event.sender !== window.webContents ||
        event.senderFrame !== window.webContents.mainFrame
      )
        throw new Error("IPC sender denied.");
      return fn(...args);
    });
  }
  handle("app:snapshot", () => controller.snapshot());
  handle("cad:acknowledge-recovery", (mode) =>
    controller.acknowledgeRecovery(
      z.enum(["inspected", "abandon-new"]).optional().parse(mode),
    ),
  );
  handle("project:import-workbook", async () => {
    if (controller.snapshot().busy)
      throw new Error("Wait for the current task before importing a workbook.");
    const projectId = controller.snapshot().activeProjectId;
    const selected = await dialog.showOpenDialog(window, {
      title: "Import one engineering worksheet",
      properties: ["openFile"],
      filters: [{ name: "Excel workbook", extensions: ["xlsx"] }],
    });
    if (selected.canceled || !selected.filePaths[0])
      return {
        ok: false,
        error: { code: "CANCELLED", message: "Workbook import cancelled." },
      };
    if (controller.snapshot().activeProjectId !== projectId)
      throw new Error("Project changed while choosing the workbook.");
    const path = selected.filePaths[0];
    if (statSync(path).size > 32 * 1024 * 1024)
      throw new Error("Workbook exceeds 32 MiB.");
    return controller.importWorkbook(readFileSync(path), basename(path));
  });
  handle("project:answer", (id, answer) =>
    controller.answerQuestion(
      z.string().uuid().parse(id),
      z.string().trim().min(1).max(5000).parse(answer),
    ),
  );
  handle("project:workbench", (name, args) =>
    controller.workbench(
      z.string().min(1).max(80).parse(name),
      z.record(z.string(), z.unknown()).parse(args),
    ),
  );
  handle("cad:clear-selection", () => controller.clearGeometrySelection());
  handle("app:diagnose", () => controller.diagnose());
  handle("input:voice-typing", () => {
    const snapshot = controller.snapshot();
    if (
      snapshot.projects.find((p) => p.id === snapshot.activeProjectId)
        ?.archivedAt
    )
      throw new Error("Restore this project before dictating a prompt.");
    return voiceTyping.open(
      window.getNativeWindowHandle().readUInt32LE(0),
      () => window.isFocused() && window.webContents.isFocused(),
    );
  });
  handle("cad:launch", (program) => {
    if (controller.snapshot().busy)
      throw new Error("Wait for the current task before launching CAD.");
    return launchCad(z.enum(["freecad", "solidworks"]).parse(program));
  });
  handle("project:create", (name) =>
    controller.createProject(z.string().trim().min(1).max(120).parse(name)),
  );
  handle("project:select", (id) =>
    controller.selectProject(z.string().uuid().parse(id)),
  );
  handle("project:rename", (id, name) =>
    controller.renameProject(
      z.string().uuid().parse(id),
      z.string().trim().min(1).max(120).parse(name),
    ),
  );
  handle("project:archive", (id, archived) =>
    controller.archiveProject(
      z.string().uuid().parse(id),
      z.boolean().parse(archived),
    ),
  );
  handle("cad:bind", (binding) =>
    controller.bind(
      z
        .object({
          sessionId: z.string().min(1).max(300),
          documentId: z.string().min(1).max(2048),
        })
        .strict()
        .parse(binding),
    ),
  );
  handle("app:settings", async (value) => {
    const settings = settingsSchema.parse(value);
    const result = await controller.updateSettings(settings);
    if (settings.freecadToken) {
      token = settings.freecadToken;
      writeFileSync(secretPath, safeStorage.encryptString(token));
    }
    window.setAlwaysOnTop(result.settings.alwaysOnTop);
    if (settings.compact !== undefined)
      window.setSize(settings.compact ? 520 : 1380, 920);
    return result;
  });
  handle("project:privacy", (allow) =>
    controller.setCloudAllowed(z.boolean().parse(allow)),
  );
  handle("viewport:markup", (input) =>
    controller.saveViewportMarkup(markupInputSchema.parse(input)),
  );
  handle("agent:send", (prompt, attachments) =>
    controller.send(
      z.string().trim().min(1).max(50000).parse(prompt),
      z.array(z.string().uuid()).max(4).optional().parse(attachments),
    ),
  );
  handle("agent:cancel", () => controller.cancel());
  handle("cad:tool", (operation, args) => {
    const op = z
      .enum(Object.keys(operationSchemas) as [Operation, ...Operation[]])
      .parse(operation);
    return controller.runTool(op, args);
  });
  handle("cad:approve", (id, allow, feedback) =>
    controller.approve(
      z.string().uuid().parse(id),
      z.boolean().parse(allow),
      z.string().trim().min(1).max(5000).optional().parse(feedback),
    ),
  );
  handle("cad:review-plan", (id, decision, feedback) =>
    controller.reviewPlan(
      z.string().uuid().parse(id),
      z.enum(["approve", "decline", "changes"]).parse(decision),
      z.string().trim().min(1).max(5000).optional().parse(feedback),
    ),
  );
  handle("cad:review-workflow", (id, decision, feedback, expectedStage) =>
    controller.reviewWorkflow(
      z.string().uuid().parse(id),
      z.enum(["approve", "continue", "decline", "changes"]).parse(decision),
      z.string().trim().min(1).max(5000).optional().parse(feedback),
      z.number().int().min(0).max(7).optional().parse(expectedStage),
    ),
  );
  handle("project:folder", () => {
    const folder = join(
      directory,
      "projects",
      controller.snapshot().activeProjectId,
    );
    mkdirSync(folder, { recursive: true });
    return shell.openPath(folder);
  });
  handle("references:list", (projectId) =>
    controller.referenceLibrary(z.string().uuid().parse(projectId)).list(),
  );
  handle("references:preview", (projectId, assetId, page) =>
    controller
      .referenceLibrary(z.string().uuid().parse(projectId))
      .execute("view_reference", {
        assetId: z.string().uuid().parse(assetId),
        page: z.number().int().min(1).max(500).default(1).parse(page),
      }),
  );
  handle("references:attach", async (projectId) => {
    const key = z.string().uuid().parse(projectId);
    controller.referenceLibrary(key, true);
    const selection = await dialog.showOpenDialog(window, {
      title: "Attach engineering references",
      properties: ["openFile", "multiSelections"],
      filters: [
        {
          name: "Images, drawings, STEP and ZIP",
          extensions: [
            "png",
            "jpg",
            "jpeg",
            "webp",
            "pdf",
            "step",
            "stp",
            "zip",
          ],
        },
      ],
    });
    const library = controller.referenceLibrary(key, true);
    if (selection.canceled) return [];
    if (selection.filePaths.length > 20)
      throw new Error("Attach at most 20 references at once.");
    return selection.filePaths.map((path) => {
      if (statSync(path).size > 32 * 1024 * 1024)
        throw new Error("Reference exceeds 32 MiB.");
      return library.add(readFileSync(path), basename(path));
    });
  });
  handle("references:source", (projectId, assetId) => {
    const { asset } = controller
      .referenceLibrary(z.string().uuid().parse(projectId))
      .resolve(z.string().uuid().parse(assetId));
    if (!asset.sourceUrl)
      throw new Error("This reference was attached locally.");
    return shell.openExternal(publicUrl(asset.sourceUrl).href);
  });
  handle("bridge:install", async () => {
    const selection = await dialog.showOpenDialog(window, {
      title: "Choose the FreeCAD user Mod directory",
      properties: ["openDirectory", "createDirectory"],
    });
    if (selection.canceled || !selection.filePaths[0])
      return "Setup cancelled.";
    const target = join(selection.filePaths[0], "CADCopilot");
    if (existsSync(target))
      throw new Error(
        "CADCopilot addon already exists. Remove or back it up manually before reinstalling.",
      );
    mkdirSync(target, { recursive: true });
    cpSync(join(resources, "freecad"), target, {
      recursive: true,
      filter: (path) =>
        !path.includes("__pycache__") && !path.includes("tests"),
    });
    const exportRoot = join(directory, "exports");
    mkdirSync(exportRoot, { recursive: true });
    writeFileSync(
      join(target, "config.json"),
      JSON.stringify(
        { host: "127.0.0.1", port: 9876, token, workspace: exportRoot },
        null,
        2,
      ),
    );
    return `Installed bridge into ${target}. Restart FreeCAD, then run diagnostics. The local bridge token is in the addon config; keep that file private.`;
  });
  window.once("ready-to-show", () => {
    window.show();
    window.focus();
    if (dev) console.log("[dev] CAD Copilot window is ready.");
  });
  window.on("close", () =>
    writeFileSync(
      join(directory, "window.json"),
      JSON.stringify(window.getNormalBounds()),
    ),
  );
  if (dev) await window.loadURL("http://127.0.0.1:5173");
  else await window.loadFile(join(__dirname, "../renderer/index.html"));
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    if (window?.isMinimized()) window.restore();
    window?.show();
    window?.focus();
  });
  app
    .whenReady()
    .then(start)
    .catch((error) => {
      dialog.showErrorBox("CAD Copilot could not start", String(error));
      app.quit();
    });
}
app.on("window-all-closed", () => app.quit());
let disposed = false,
  disposing = false;
app.on("before-quit", (event) => {
  if (controller && !disposed) {
    event.preventDefault();
    if (!disposing) {
      disposing = true;
      void controller.dispose().finally(() => {
        disposed = true;
        app.quit();
      });
    }
  }
});
