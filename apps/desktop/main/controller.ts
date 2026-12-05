import { randomUUID } from "node:crypto";
import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import type {
  AiProvider,
  AppEvent,
  AppSettings,
  AppSnapshot,
  Approval,
  CadBinding,
  Diagnostics,
  Operation,
  Project,
  ToolResult,
} from "../../../packages/shared-types/src";
import { ToolBroker } from "../../../packages/core/src/broker";
import { discoverTools } from "../../../packages/core/src/tools";
import { ProjectStore } from "../../../packages/storage/src";
import { FreecadAdapter } from "../../../packages/cad-adapters/src/freecad";
import { SolidworksAdapter } from "../../../packages/cad-adapters/src/solidworks";
import { CodexProvider } from "../../../packages/ai-providers/src/codex";
export const DEFAULT_SETTINGS: AppSettings = {
  theme: "dark",
  mode: "plan",
  model: "",
  effort: "",
  provider: "codex",
  freecadUrl: "http://127.0.0.1:9876",
  freecadToken: "",
  codexPath: "codex",
  alwaysOnTop: false,
  compact: false,
};
export class Controller {
  private store: ProjectStore;
  private projects: Project[];
  private activeId: string;
  private config: AppSettings;
  private diagnostics: Diagnostics = {
    sessions: [],
    providers: [],
    platform: process.platform,
    appVersion: "0.3.0",
    python: "Not probed; FreeCAD uses its own embedded Python.",
    timestamp: "",
  };
  private provider: AiProvider;
  private adapters;
  private broker: ToolBroker;
  private events: AppEvent[] = [];
  private busy = false;
  private abort?: AbortController;
  private pending = new Map<
    string,
    { approval: Approval; resolve: (allow: boolean) => void }
  >();
  constructor(
    private directory: string,
    resources: string,
    settings: Partial<AppSettings>,
    private emit: (event: AppEvent) => void,
  ) {
    this.store = new ProjectStore(directory);
    this.config = {
      ...DEFAULT_SETTINGS,
      ...this.store.preference<Partial<AppSettings>>("settings"),
      ...settings,
    };
    this.projects = this.store.list();
    if (!this.projects.length)
      this.projects.push(this.newProject("Untitled engineering project"));
    const active = this.projects.find((p) => !p.archivedAt);
    if (active) this.activeId = active.id;
    else {
      const created = this.newProject("Untitled engineering project");
      this.projects.push(created);
      this.activeId = created.id;
    }
    this.provider = new CodexProvider({ executable: this.config.codexPath });
    this.adapters = [
      new FreecadAdapter({
        url: this.config.freecadUrl,
        token: this.config.freecadToken,
      }),
      new SolidworksAdapter(
        join(resources, "solidworks", "probe.ps1"),
        undefined,
        join(directory, "projects"),
        (message) => this.progress(message),
      ),
    ];
    this.broker = new ToolBroker({
      adapters: this.adapters,
      getSessions: () => this.diagnostics.sessions,
      approve: (a, s) => this.requestApproval(a, s),
      log: (entry) => {
        const project =
          this.projects.find((p) => p.id === this.taskProjectId) ??
          this.project();
        project.operations.push(entry);
        project.operations = project.operations.slice(-500);
        this.store.save(project);
        const line = JSON.stringify({ ...entry, arguments: undefined });
        appendFileSync(join(directory, "operations.jsonl"), line + "\n");
        this.progress(
          `${entry.operation}: ${entry.result.ok ? "completed" : (entry.result.error?.message ?? "failed")}`,
        );
      },
    });
  }
  private taskProjectId?: string;
  private idleWaiters: Array<() => void> = [];
  private notifyIdle() {
    for (const resolve of this.idleWaiters.splice(0)) resolve();
  }
  private adoptResult(
    result: ToolResult,
    binding: CadBinding,
    project: Project,
  ) {
    const data = result.data as
      | {
          documentId?: string;
          documentName?: string;
          writable?: boolean;
          projectId?: string;
        }
      | undefined;
    if (
      typeof data?.documentId === "string" &&
      data.documentId &&
      !data.documentId.startsWith("__")
    ) {
      binding.documentId = data.documentId;
      project.binding = { ...binding };
      const session = this.diagnostics.sessions.find(
        (s) => s.id === binding.sessionId,
      );
      if (session && !session.documents.some((d) => d.id === data.documentId))
        session.documents.push({
          id: data.documentId,
          name: data.documentName ?? data.documentId,
        });
      const document = session?.documents.find((d) => d.id === data.documentId);
      if (document && data.documentName) document.name = data.documentName;
      if (document && data.writable !== undefined)
        document.writable = data.writable;
      if (document && data.projectId) document.projectId = data.projectId;
    }
  }
  private newProject(name: string): Project {
    const now = new Date().toISOString();
    const p: Project = {
      id: randomUUID(),
      name,
      createdAt: now,
      updatedAt: now,
      messages: [],
      requirements: [],
      decisions: [],
      operations: [],
      cloudAllowed: false,
    };
    this.store.save(p);
    return p;
  }
  private project() {
    const p = this.projects.find((p) => p.id === this.activeId);
    if (!p) throw new Error("Project not found");
    return p;
  }
  snapshot(): AppSnapshot {
    const { freecadToken: _, ...settings } = this.config;
    return {
      projects: this.projects,
      activeProjectId: this.activeId,
      settings,
      diagnostics: this.diagnostics,
      busy: this.busy,
      events: this.events,
      approvals: [...this.pending.values()].map((v) => v.approval),
    };
  }
  private publish() {
    this.emit({ type: "snapshot", snapshot: this.snapshot() });
  }
  private progress(message: string) {
    const event: AppEvent = {
      type: "progress",
      message,
      timestamp: new Date().toISOString(),
    };
    this.events.push(event);
    this.events = this.events.slice(-80);
    this.emit(event);
  }
  async diagnose() {
    if (this.busy)
      throw new Error(
        "Wait for the current task before refreshing connections.",
      );
    this.progress("Checking local CAD bridges and Codex App Server…");
    const [sessions, provider] = await Promise.all([
      Promise.all(this.adapters.map((a) => a.probe())),
      this.provider.probe(),
    ]);
    this.diagnostics = {
      ...this.diagnostics,
      sessions: sessions.flat(),
      providers: [
        provider,
        {
          id: "claude",
          name: "Claude Code",
          installed: false,
          connected: false,
          authenticated: false,
          models: [],
          capabilities: [],
          detail:
            "Integration deferred. Use an installed unmodified binary under current Anthropic terms; no credential reuse is implemented.",
        },
      ],
      timestamp: new Date().toISOString(),
    };
    this.progress("Connection checks finished.");
    this.publish();
    return this.snapshot();
  }
  createProject(name: string) {
    if (this.busy) throw new Error("Finish the active task first.");
    const p = this.newProject(name.trim() || "Untitled project");
    this.projects.unshift(p);
    this.activeId = p.id;
    this.publish();
    return this.snapshot();
  }
  selectProject(id: string) {
    if (!this.projects.some((p) => p.id === id))
      throw new Error("Unknown project");
    this.activeId = id;
    this.publish();
    return this.snapshot();
  }
  renameProject(id: string, name: string) {
    if (this.busy)
      throw new Error("Wait for the current task before changing projects.");
    const project = this.projects.find((p) => p.id === id);
    if (!project) throw new Error("Project not found.");
    name = name.trim();
    if (!name || name.length > 120)
      throw new Error("Use a project name between 1 and 120 characters.");
    project.name = name;
    this.store.save(project);
    this.publish();
    return this.snapshot();
  }
  archiveProject(id: string, archived: boolean) {
    if (this.busy)
      throw new Error("Wait for the current task before archiving projects.");
    const project = this.projects.find((p) => p.id === id);
    if (!project) throw new Error("Project not found.");
    if (archived) project.archivedAt = new Date().toISOString();
    else delete project.archivedAt;
    this.store.save(project);
    if (archived && this.activeId === id) {
      const next = this.projects.find((p) => !p.archivedAt);
      if (next) this.activeId = next.id;
      else {
        const created = this.newProject("Untitled engineering project");
        this.projects.push(created);
        this.activeId = created.id;
      }
    }
    if (!archived) this.activeId = id;
    this.publish();
    return this.snapshot();
  }
  bind(binding: CadBinding) {
    if (this.busy) throw new Error("Target is locked while a task is running.");
    if (this.project().archivedAt)
      throw new Error("Restore the project before selecting a CAD target.");
    const s = this.diagnostics.sessions.find((s) => s.id === binding.sessionId);
    if (
      !s?.ready ||
      (binding.documentId !== "__new__" &&
        !s.documents.some((d) => d.id === binding.documentId))
    )
      throw new Error("CAD target is unavailable.");
    this.project().binding = { ...binding };
    this.project().threadId = undefined;
    this.store.save(this.project());
    this.publish();
    return this.snapshot();
  }
  async updateSettings(changes: Partial<AppSettings>) {
    if (this.busy) throw new Error("Settings are locked during a task.");
    const next = { ...this.config, ...changes };
    new FreecadAdapter({ url: next.freecadUrl, token: next.freecadToken });
    if (next.codexPath !== this.config.codexPath) {
      await this.provider.dispose();
      this.provider = new CodexProvider({ executable: next.codexPath });
    }
    this.config = next;
    this.adapters[0] = new FreecadAdapter({
      url: next.freecadUrl,
      token: next.freecadToken,
    });
    const { freecadToken: _, ...safe } = next;
    this.store.setPreference("settings", safe);
    this.publish();
    return this.snapshot();
  }
  async setCloudAllowed(allowed: boolean) {
    if (this.busy) throw new Error("Task in progress");
    this.project().cloudAllowed = allowed;
    this.store.save(this.project());
    this.publish();
    return this.snapshot();
  }
  async send(prompt: string) {
    if (this.busy) throw new Error("A task is already running.");
    const p = this.project();
    if (p.archivedAt)
      throw new Error("Restore this project before continuing work.");
    const target = this.diagnostics.sessions.find(
      (s) => s.id === p.binding?.sessionId,
    );
    if (
      target?.program === "freecad" &&
      /\b(?:in|using|use|switch\s+to)\s+(?:solid\s?works)\b/i.test(prompt)
    )
      throw new Error(
        "This request names SOLIDWORKS, but this project targets FreeCAD. Select SOLIDWORKS before sending; your request has not been run.",
      );
    if (!p.cloudAllowed)
      throw new Error(
        "Enable cloud processing for this project before sending engineering context to Codex.",
      );
    const binding = p.binding ? { ...p.binding } : undefined;
    const status = this.diagnostics.providers.find(
      (s) => s.id === this.config.provider,
    );
    if (!status?.authenticated)
      throw new Error(
        "Run diagnostics and authenticate the installed Codex CLI first.",
      );
    this.busy = true;
    this.taskProjectId = p.id;
    this.abort = new AbortController();
    const taskId = randomUUID();
    const assistantId = randomUUID();
    p.messages.push(
      {
        id: randomUUID(),
        role: "user",
        text: prompt,
        createdAt: new Date().toISOString(),
      },
      {
        id: assistantId,
        role: "assistant",
        text: "",
        createdAt: new Date().toISOString(),
      },
    );
    this.store.save(p);
    this.publish();
    try {
      const session = this.diagnostics.sessions.find(
        (s) => s.id === binding?.sessionId,
      );
      const operations = session?.capabilities ?? [];
      const context = JSON.stringify({
        requirements: p.requirements,
        decisions: p.decisions,
        binding,
        targetApplication: session?.label ?? null,
        targetDocument:
          session?.documents.find((d) => d.id === binding?.documentId)?.name ??
          "New part",
        availableOperations: operations,
        units: "millimetres and degrees",
        recentOperations: p.operations.slice(-10),
        conversation: p.messages.slice(-12).filter((m) => m.id !== assistantId),
        permissionMode: this.config.mode,
      });
      await this.provider.run(
        {
          prompt,
          cwd: this.directory,
          model: this.config.model || undefined,
          effort: this.config.effort || undefined,
          threadId: p.threadId,
          context,
          tools: discoverTools(operations),
          signal: this.abort.signal,
        },
        (event) => {
          if (event.type === "text") {
            const m = p.messages.find((m) => m.id === assistantId)!;
            m.text += event.delta;
            this.emit({ type: "text", projectId: p.id, delta: event.delta });
          } else if (event.type === "thread") p.threadId = event.threadId;
          else if (event.type === "progress") this.progress(event.message);
          else if (event.type === "error") this.progress(event.message);
        },
        async (name, args) => {
          if (!binding)
            return {
              ok: false,
              error: {
                code: "NO_TARGET",
                message: "No CAD document was bound when this task began.",
              },
            };
          const result = await this.broker.execute(
            name as Operation,
            args,
            binding,
            taskId,
            this.config.mode,
            this.abort!.signal,
            p.id,
          );
          this.adoptResult(result, binding, p);
          return result;
        },
      );
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      p.messages.find((m) => m.id === assistantId)!.text +=
        `\n\nTask stopped: ${text}`;
      this.emit({ type: "error", message: text });
    } finally {
      this.busy = false;
      this.taskProjectId = undefined;
      this.store.save(p);
      this.publish();
      this.notifyIdle();
    }
  }
  async runTool(
    operation: Operation,
    args: Record<string, unknown>,
  ): Promise<ToolResult> {
    if (this.busy) throw new Error("A task is already running.");
    const p = this.project();
    if (!p.binding) throw new Error("Select a CAD target first.");
    if (p.archivedAt)
      throw new Error("Restore this project before continuing work.");
    const binding = { ...p.binding };
    this.busy = true;
    this.taskProjectId = p.id;
    this.abort = new AbortController();
    this.publish();
    try {
      const result = await this.broker.execute(
        operation,
        args,
        binding,
        randomUUID(),
        this.config.mode,
        this.abort.signal,
        p.id,
      );
      this.adoptResult(result, binding, p);
      this.store.save(p);
      return result;
    } finally {
      this.busy = false;
      this.taskProjectId = undefined;
      this.publish();
      this.notifyIdle();
    }
  }
  private requestApproval(
    approval: Approval,
    signal: AbortSignal,
  ): Promise<boolean> {
    return new Promise((resolve) => {
      let timer: ReturnType<typeof setTimeout>;
      const finish = (allow: boolean) => {
        clearTimeout(timer);
        signal.removeEventListener("abort", cancel);
        this.pending.delete(approval.id);
        this.publish();
        resolve(allow);
      };
      const cancel = () => finish(false);
      timer = setTimeout(cancel, 300000);
      this.pending.set(approval.id, { approval, resolve: finish });
      signal.addEventListener("abort", cancel, { once: true });
      if (signal.aborted) cancel();
      else this.publish();
    });
  }
  approve(id: string, allow: boolean) {
    const pending = this.pending.get(id);
    if (!pending) throw new Error("Approval expired or was already used.");
    pending.resolve(allow);
  }
  async cancel() {
    this.abort?.abort();
    this.progress(
      "Cancellation requested. Waiting for any started native CAD operation; model changes are not reverted.",
    );
    for (const p of [...this.pending.values()]) p.resolve(false);
    await this.provider.cancel();
  }
  async dispose() {
    await this.cancel().catch(() => {});
    if (this.busy)
      await new Promise<void>((resolve) => this.idleWaiters.push(resolve));
    await this.provider.dispose();
    await Promise.all(
      this.adapters.map((adapter) =>
        "dispose" in adapter ? adapter.dispose() : Promise.resolve(),
      ),
    );
    this.store.close();
  }
}
