import { contextBridge, ipcRenderer } from "electron";
import type { DesktopApi, AppEvent } from "../../../packages/shared-types/src";
const api: DesktopApi = {
  saveViewportMarkup: (input) => ipcRenderer.invoke("viewport:markup", input),
  openWindowsVoiceTyping: () => ipcRenderer.invoke("input:voice-typing"),
  acknowledgeRecovery: (mode) =>
    ipcRenderer.invoke("cad:acknowledge-recovery", mode),
  importWorkbook: () => ipcRenderer.invoke("project:import-workbook"),
  answerQuestion: (id, answer) =>
    ipcRenderer.invoke("project:answer", id, answer),
  workbench: (name, args) =>
    ipcRenderer.invoke("project:workbench", name, args),
  listReferences: (projectId) =>
    ipcRenderer.invoke("references:list", projectId),
  attachReferences: (projectId) =>
    ipcRenderer.invoke("references:attach", projectId),
  previewReference: (projectId, assetId, page) =>
    ipcRenderer.invoke("references:preview", projectId, assetId, page),
  openReferenceSource: (projectId, assetId) =>
    ipcRenderer.invoke("references:source", projectId, assetId),
  snapshot: () => ipcRenderer.invoke("app:snapshot"),
  clearGeometrySelection: () => ipcRenderer.invoke("cad:clear-selection"),
  diagnose: () => ipcRenderer.invoke("app:diagnose"),
  launchCad: (program) => ipcRenderer.invoke("cad:launch", program),
  createProject: (name) => ipcRenderer.invoke("project:create", name),
  selectProject: (id) => ipcRenderer.invoke("project:select", id),
  renameProject: (id, name) => ipcRenderer.invoke("project:rename", id, name),
  archiveProject: (id, archived) =>
    ipcRenderer.invoke("project:archive", id, archived),
  bind: (b) => ipcRenderer.invoke("cad:bind", b),
  settings: (s) => ipcRenderer.invoke("app:settings", s),
  send: (p, attachments) => ipcRenderer.invoke("agent:send", p, attachments),
  cancel: () => ipcRenderer.invoke("agent:cancel"),
  runTool: (op, args) => ipcRenderer.invoke("cad:tool", op, args),
  approve: (id, allow, feedback) =>
    ipcRenderer.invoke("cad:approve", id, allow, feedback),
  reviewPlan: (id, decision, feedback) =>
    ipcRenderer.invoke("cad:review-plan", id, decision, feedback),
  reviewWorkflow: (id, decision, feedback, expectedStage) =>
    ipcRenderer.invoke(
      "cad:review-workflow",
      id,
      decision,
      feedback,
      expectedStage,
    ),
  onEvent: (listener) => {
    const handler = (_: Electron.IpcRendererEvent, event: AppEvent) =>
      listener(event);
    ipcRenderer.on("app:event", handler);
    return () => ipcRenderer.removeListener("app:event", handler);
  },
  openProjectFolder: () => ipcRenderer.invoke("project:folder"),
  installFreecadBridge: () => ipcRenderer.invoke("bridge:install"),
};
contextBridge.exposeInMainWorld("cadCopilot", api);
contextBridge.exposeInMainWorld("projectPrivacy", {
  setCloudAllowed: (allow: boolean) =>
    ipcRenderer.invoke("project:privacy", allow),
});
