import { randomUUID } from "node:crypto";
import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import type {
  AiProvider,
  AppEvent,
  AppSettings,
  AppSnapshot,
  Approval,
  ApprovalDecision,
  CadPlan,
  CadAdapter,
  CadBinding,
  Diagnostics,
  Operation,
  Project,
  ToolResult,
} from "../../../packages/shared-types/src";
import { ToolBroker } from "../../../packages/core/src/broker";
import {
  discoverTools,
  operationSchemas,
  parseProposal,
  proposalTool,
  writeOperations,
} from "../../../packages/core/src/tools";
import { ProjectStore } from "../../../packages/storage/src";
import { FreecadAdapter } from "../../../packages/cad-adapters/src/freecad";
import { SolidworksAdapter } from "../../../packages/cad-adapters/src/solidworks";
import { CodexProvider } from "../../../packages/ai-providers/src/codex";
import { promptBlocker } from "../../../packages/core/src/prompt-readiness";
import {
  ReferenceLibrary,
  referenceTools,
  isReferenceTool,
} from "./references";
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
    appVersion: "0.7.1",
    python: "Not probed; FreeCAD uses its own embedded Python.",
    timestamp: "",
  };
  private provider: AiProvider;
  private adapters: CadAdapter[];
  private broker: ToolBroker;
  private events: AppEvent[] = [];
  private busy = false;
  private task?: AppSnapshot["task"];
  private approvedPlan?: CadPlan;
  private viewportSelection?: {
    projectId: string;
    binding: CadBinding;
    data: unknown;
  };
  private abort?: AbortController;
  private pending = new Map<
    string,
    { approval: Approval; resolve: (decision: ApprovalDecision) => void }
  >();
  constructor(
    private directory: string,
    resources: string,
    settings: Partial<AppSettings>,
    private emit: (event: AppEvent) => void,
    dependencies: { provider?: AiProvider; adapters?: CadAdapter[] } = {},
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
    this.provider =
      dependencies.provider ??
      new CodexProvider({ executable: this.config.codexPath });
    this.adapters = dependencies.adapters ?? [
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
        if (entry.operation === "inspect_reference")
          this.viewportSelection = entry.result.ok
            ? {
                projectId: project.id,
                binding: { ...entry.binding },
                data: entry.result.data,
              }
            : undefined;
        if (entry.operation === "get_viewport" && !entry.result.ok)
          this.viewportSelection = undefined;
        if (
          [
            "CAD_CONNECTION_LOST",
            "INSPECTION_TIMEOUT",
            "OUTCOME_UNKNOWN",
          ].includes(entry.result.error?.code ?? "") &&
          entry.binding.sessionId.startsWith("solidworks:")
        ) {
          const session = this.diagnostics.sessions.find(
            (s) => s.id === entry.binding.sessionId,
          );
          if (session) {
            session.ready = false;
            session.connected = false;
            session.detail = entry.result.error!.message;
          }
          this.viewportSelection = undefined;
        }
        if (
          [
            "build_part",
            "modify_part",
            "sketch_face",
            "restore_checkpoint",
            "import_part",
            "import_reference_step",
            "open_project_part",
          ].includes(entry.operation)
        )
          this.viewportSelection = undefined;
        if (
          entry.operation === "get_viewport" &&
          entry.result.ok &&
          this.viewportSelection
        ) {
          const selected = this.viewportSelection.data as {
            updateStamp?: number;
            snapshotId?: string;
          };
          const view = entry.result.data as {
            updateStamp?: number;
            snapshotId?: string;
          };
          if (
            selected.updateStamp !== view.updateStamp ||
            selected.snapshotId !== view.snapshotId
          )
            this.viewportSelection = undefined;
        }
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
          path?: string;
          modelId?: string;
          assetId?: string;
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
      if (document && data.path) document.path = data.path;
      if (document && data.modelId) document.modelId = data.modelId;
      if (document && data.assetId) document.assetId = data.assetId;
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
      task: this.task,
    };
  }
  private publish() {
    this.emit({ type: "snapshot", snapshot: this.snapshot() });
  }
  referenceLibrary(projectId: string, write = false) {
    const project = this.projects.find((p) => p.id === projectId);
    if (!project || projectId !== this.activeId)
      throw new Error("Select this project before opening its references.");
    if (write && (this.busy || project.archivedAt))
      throw new Error(
        "Wait for the task to finish and restore the project before attaching references.",
      );
    return new ReferenceLibrary(this.directory, projectId);
  }
  private progress(message: string) {
    const event: AppEvent = {
      type: "progress",
      message,
      timestamp: new Date().toISOString(),
      taskId: this.task?.id,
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
    const probingProvider = this.provider;
    const [sessions, provider] = await Promise.all([
      Promise.all(this.adapters.map((a) => a.probe())),
      probingProvider.probe(),
    ]);
    const currentProvider =
      probingProvider === this.provider
        ? provider
        : this.diagnostics.providers.find((p) => p.id === this.config.provider);
    this.diagnostics = {
      ...this.diagnostics,
      sessions: sessions.flat(),
      providers: [
        ...(currentProvider ? [currentProvider] : []),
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
    if (this.busy)
      throw new Error("Wait for the current task before switching projects.");
    if (!this.projects.some((p) => p.id === id))
      throw new Error("Unknown project");
    this.activeId = id;
    this.viewportSelection = undefined;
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
    this.viewportSelection = undefined;
    this.project().threadId = undefined;
    this.store.save(this.project());
    this.publish();
    return this.snapshot();
  }
  async updateSettings(changes: Partial<AppSettings>) {
    if (this.busy) throw new Error("Settings are locked during a task.");
    const next = { ...this.config, ...changes };
    new FreecadAdapter({ url: next.freecadUrl, token: next.freecadToken });
    const providerChanged = next.codexPath !== this.config.codexPath;
    if (providerChanged) {
      await this.provider.dispose();
      this.provider = new CodexProvider({ executable: next.codexPath });
      this.diagnostics.providers = this.diagnostics.providers.filter(
        (p) => p.id !== "codex",
      );
    }
    this.config = next;
    this.adapters[0] = new FreecadAdapter({
      url: next.freecadUrl,
      token: next.freecadToken,
    });
    const { freecadToken: _, ...safe } = next;
    this.store.setPreference("settings", safe);
    this.publish();
    if (providerChanged) {
      const probingProvider = this.provider;
      this.progress("Checking the configured Codex executable…");
      const provider = await probingProvider.probe();
      if (probingProvider === this.provider) {
        this.diagnostics.providers = [
          provider,
          ...this.diagnostics.providers.filter((p) => p.id !== "codex"),
        ];
        this.publish();
      }
    }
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
    const pendingPlan = p.cadPlans?.find((plan) => plan.status === "pending");
    if (
      pendingPlan &&
      /^(?:i\s+)?approv(?:e|ed)(?:\s+(?:it|the\s+plan))?[.!]?$/i.test(
        prompt.trim(),
      )
    ) {
      p.messages.push({
        id: randomUUID(),
        role: "user",
        text: prompt,
        createdAt: new Date().toISOString(),
      });
      return this.reviewPlan(pendingPlan.id, "approve");
    }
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
    const binding = p.binding ? { ...p.binding } : undefined;
    const status = this.diagnostics.providers.find(
      (s) => s.id === this.config.provider,
    );
    const blocker = promptBlocker({
      prompt,
      busy: this.busy,
      archived: Boolean(p.archivedAt),
      cloudAllowed: p.cloudAllowed,
      provider: status,
      targetMismatch: false,
    });
    if (blocker) throw new Error(blocker.reason);
    this.busy = true;
    this.taskProjectId = p.id;
    const taskId = randomUUID();
    this.task = {
      id: taskId,
      projectId: p.id,
      kind: "ai",
      label: "AI working",
      startedAt: new Date().toISOString(),
      stopping: false,
    };
    this.abort = new AbortController();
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
    this.progress("Codex is preparing your CAD request…");
    this.publish();
    try {
      const session = this.diagnostics.sessions.find(
        (s) => s.id === binding?.sessionId,
      );
      const targetDocument = session?.documents.find(
        (d) => d.id === binding?.documentId,
      );
      const operations = (session?.capabilities ?? []).filter(
        (op) =>
          op !== "get_viewport" &&
          (targetDocument?.kind !== "assembly" ||
            [
              "list_documents",
              "get_model_state",
              "get_selection",
              "get_assembly_structure",
              "list_project_parts",
              "open_project_part",
            ].includes(op)),
      );
      const context = JSON.stringify({
        selectedGeometry:
          this.viewportSelection?.projectId === p.id &&
          JSON.stringify(this.viewportSelection.binding) ===
            JSON.stringify(binding)
            ? this.viewportSelection.data
            : undefined,
        requirements: p.requirements,
        decisions: p.decisions,
        binding,
        targetApplication: session?.label ?? null,
        targetDocument:
          session?.documents.find((d) => d.id === binding?.documentId)?.name ??
          "New part",
        availableOperations: operations,
        units: "millimetres and degrees",
        recentOperations: p.operations.slice(-8).map((o) => ({
          operation: o.operation,
          ok: o.result.ok,
          error: o.result.error,
          checkpointId: o.result.checkpointId,
          data:
            o.result.data && typeof o.result.data === "object"
              ? Object.fromEntries(
                  Object.entries(
                    o.result.data as Record<string, unknown>,
                  ).filter(
                    ([key]) =>
                      ![
                        "features",
                        "completedSteps",
                        "faces",
                        "edges",
                        "dimensions",
                      ].includes(key),
                  ),
                )
              : o.result.data,
        })),
        conversation: p.messages.slice(-12).filter((m) => m.id !== assistantId),
        permissionMode: this.config.mode,
        recentPlans: (p.cadPlans ?? [])
          .slice(-3)
          .map(({ result, ...plan }) => plan),
      });
      const tools = [...referenceTools, ...discoverTools(operations)];
      if (this.config.mode === "plan" || this.config.mode === "advanced") {
        const proposal = proposalTool(operations);
        if (proposal) tools.unshift(proposal);
      }
      let proposalMade = false;
      await this.provider.run(
        {
          prompt,
          cwd: this.directory,
          model: this.config.model || undefined,
          effort: this.config.effort || undefined,
          threadId: p.threadId,
          context,
          tools,
          signal: this.abort.signal,
          onStopping: () => {
            this.abort?.abort();
            if (this.task) this.task.stopping = true;
            this.publish();
          },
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
          if (isReferenceTool(name) && !proposalMade) {
            const result = await new ReferenceLibrary(
              this.directory,
              p.id,
            ).execute(name, args, this.abort?.signal);
            this.progress(
              `${name.replaceAll("_", " ")}: ${result.ok ? "completed" : result.error?.message}`,
            );
            return result;
          }
          if (proposalMade)
            return {
              ok: false,
              error: {
                code: "PLAN_PENDING",
                message:
                  "The concrete plan is waiting for the application's review buttons. End this turn; do not make further CAD calls.",
              },
            };
          if (!binding)
            return {
              ok: false,
              error: {
                code: "NO_TARGET",
                message: "No CAD document was bound when this task began.",
              },
            };
          if (
            name === "propose_cad_plan" ||
            ((this.config.mode === "plan" || this.config.mode === "advanced") &&
              writeOperations.has(name as Operation))
          ) {
            try {
              const proposal =
                name === "propose_cad_plan"
                  ? args
                  : {
                      summary: `Review ${name.replaceAll("_", " ")} before making CAD changes.`,
                      operation: name,
                      arguments: args,
                    };
              const result = await this.proposePlan(
                proposal,
                binding,
                p,
                operations,
                taskId,
              );
              proposalMade = result.ok;
              if (proposalMade) {
                const taskAbort = this.abort;
                setTimeout(() => {
                  if (this.busy && this.abort === taskAbort)
                    void this.provider.cancel().catch(() => {});
                }, 0);
              }
              return result;
            } catch (error) {
              return {
                ok: false,
                error: {
                  code: "INVALID_PLAN",
                  message:
                    error instanceof Error ? error.message : String(error),
                },
              };
            }
          }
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
      this.task = undefined;
      this.taskProjectId = undefined;
      this.store.save(p);
      this.publish();
      this.notifyIdle();
    }
  }
  private async proposePlan(
    raw: unknown,
    binding: CadBinding,
    project: Project,
    operations: Operation[],
    taskId: string,
  ): Promise<ToolResult> {
    const proposal = parseProposal(raw, operations);
    if (
      ["build_part", "create_mounting_plate", "import_reference_step"].includes(
        proposal.operation,
      ) &&
      binding.documentId !== "__new__"
    )
      throw new Error(
        "Choose Create a new part before requesting a new-part plan. The selected existing document has not been changed.",
      );
    let expectedUpdateStamp: number | undefined;
    if (
      binding.sessionId.startsWith("solidworks:") &&
      binding.documentId !== "__new__"
    ) {
      const state = await this.broker.execute(
        "get_model_state",
        {},
        binding,
        taskId,
        "ask",
        this.abort!.signal,
        project.id,
      );
      if (!state.ok) return state;
      const stamp = (state.data as { updateStamp?: number })?.updateStamp;
      if (typeof stamp === "number") expectedUpdateStamp = stamp;
    }
    for (const old of project.cadPlans ?? [])
      if (old.status === "pending") {
        old.status = "declined";
        old.feedback = "Superseded by a newer plan.";
      }
    const plan: CadPlan = {
      id: randomUUID(),
      ...structuredClone(proposal),
      binding: { ...binding },
      createdAt: new Date().toISOString(),
      status: "pending",
      expectedUpdateStamp,
    };
    project.cadPlans = [...(project.cadPlans ?? []), plan].slice(-30);
    this.store.save(project);
    this.progress(
      "Plan ready for review. Choose Approve plan, Decline, or Request changes.",
    );
    this.publish();
    return {
      ok: true,
      data: {
        status: "awaiting_approval",
        planId: plan.id,
        summary: plan.summary,
        message:
          "The application has displayed the review buttons. No CAD changes have started. End this turn; approval will execute the stored plan directly.",
      },
    };
  }
  async reviewPlan(
    id: string,
    decision: "approve" | "decline" | "changes",
    feedback?: string,
  ) {
    if (this.busy)
      throw new Error(
        "Wait for the current task to finish before reviewing this plan.",
      );
    const project = this.project();
    if (project.archivedAt)
      throw new Error("Restore this project before continuing work.");
    const plan = project.cadPlans?.find((p) => p.id === id);
    if (!plan || plan.status !== "pending")
      throw new Error("This plan is no longer waiting for approval.");
    if (decision === "changes" && !feedback?.trim())
      throw new Error("Describe the changes before requesting a revised plan.");
    if (
      decision !== "decline" &&
      JSON.stringify(project.binding) !== JSON.stringify(plan.binding)
    )
      throw new Error(
        "The CAD target changed. Decline this plan and request a new plan for the selected target.",
      );
    if (decision !== "approve") {
      plan.status = decision === "changes" ? "changes_requested" : "declined";
      plan.feedback = feedback?.trim();
      this.store.save(project);
      this.publish();
      if (decision === "changes")
        await this.send(
          `Revise this CAD plan before making changes: ${plan.summary}\nRequested changes: ${plan.feedback}\nPresent the replacement using propose_cad_plan; the previous plan is revoked.`,
        );
      else this.progress("Plan declined. No CAD changes were made.");
      return;
    }
    // Single-use authorization is kept in main and consumed by the broker for these exact arguments.
    plan.arguments = operationSchemas[plan.operation].parse(
      plan.arguments,
    ) as Record<string, unknown>;
    plan.status = "executing";
    this.store.save(project);
    this.publish();
    try {
      const result = await this.runTool(
        plan.operation,
        structuredClone(plan.arguments),
        plan,
      );
      plan.result = result;
      plan.status = result.ok ? "completed" : "failed";
      project.messages.push({
        id: randomUUID(),
        role: "assistant",
        text: result.ok
          ? `Approved plan completed: ${plan.summary}\n\nThe native CAD result and performed checks are available in Model details.`
          : `Approved plan stopped: ${result.error?.message ?? "CAD operation failed."}\n\nInspect the native document before continuing.`,
        createdAt: new Date().toISOString(),
      });
    } catch (error) {
      plan.status = "failed";
      throw error;
    } finally {
      this.store.save(project);
      this.publish();
    }
  }
  async runTool(
    operation: Operation,
    args: Record<string, unknown>,
    approvedPlan?: CadPlan,
  ): Promise<ToolResult> {
    if (this.busy) throw new Error("A task is already running.");
    const p = this.project();
    if (!p.binding) throw new Error("Select a CAD target first.");
    if (p.archivedAt)
      throw new Error("Restore this project before continuing work.");
    const binding = { ...p.binding };
    this.busy = true;
    this.taskProjectId = p.id;
    this.task = {
      id: randomUUID(),
      projectId: p.id,
      kind: "cad",
      operation,
      label: writeOperations.has(operation) ? "Updating CAD" : "Inspecting CAD",
      startedAt: new Date().toISOString(),
      stopping: false,
    };
    this.approvedPlan = approvedPlan;
    this.abort = new AbortController();
    this.progress(
      `Preparing ${operation.replaceAll("_", " ")} for the selected CAD target…`,
    );
    this.publish();
    try {
      const result = await this.broker.execute(
        operation,
        args,
        binding,
        this.task.id,
        this.config.mode,
        this.abort.signal,
        p.id,
        approvedPlan?.expectedUpdateStamp,
      );
      this.adoptResult(result, binding, p);
      this.store.save(p);
      return result;
    } finally {
      this.busy = false;
      this.task = undefined;
      this.approvedPlan = undefined;
      this.taskProjectId = undefined;
      this.publish();
      this.notifyIdle();
    }
  }
  private requestApproval(
    approval: Approval,
    signal: AbortSignal,
  ): Promise<ApprovalDecision> {
    const plan = this.approvedPlan;
    if (
      plan &&
      plan.operation === approval.operation &&
      JSON.stringify(plan.binding) === JSON.stringify(approval.binding) &&
      JSON.stringify(plan.arguments) === JSON.stringify(approval.arguments)
    ) {
      this.approvedPlan = undefined;
      return Promise.resolve({ allow: true });
    }
    return new Promise((resolve) => {
      let timer: ReturnType<typeof setTimeout>;
      const finish = (decision: ApprovalDecision) => {
        clearTimeout(timer);
        signal.removeEventListener("abort", cancel);
        this.pending.delete(approval.id);
        this.progress(
          decision.allow
            ? `Approved ${approval.operation.replaceAll("_", " ")}. Preparing the native operation…`
            : decision.feedback
              ? "Changes requested. The previous operation was not applied."
              : "Operation declined or approval expired. No new operation started.",
        );
        this.publish();
        resolve(decision);
      };
      const cancel = () => finish({ allow: false });
      timer = setTimeout(cancel, 300000);
      this.pending.set(approval.id, { approval, resolve: finish });
      this.progress(
        `Waiting for your approval: ${approval.operation.replaceAll("_", " ")}.`,
      );
      signal.addEventListener("abort", cancel, { once: true });
      if (signal.aborted) cancel();
      else this.publish();
    });
  }
  approve(id: string, allow: boolean, feedback?: string) {
    const pending = this.pending.get(id);
    if (!pending) throw new Error("Approval expired or was already used.");
    pending.resolve({ allow, feedback: allow ? undefined : feedback });
  }
  clearGeometrySelection() {
    this.viewportSelection = undefined;
  }
  async cancel() {
    if (!this.busy) return;
    this.abort?.abort();
    if (this.task) this.task.stopping = true;
    this.progress(
      "Cancellation requested. Waiting for any started native CAD operation; model changes are not reverted.",
    );
    for (const p of [...this.pending.values()]) p.resolve({ allow: false });
    this.publish();
    if (this.task?.kind === "ai") await this.provider.cancel();
  }
  async dispose() {
    await this.cancel().catch(() => {});
    if (this.busy)
      await new Promise<void>((resolve) => this.idleWaiters.push(resolve));
    await this.provider.dispose();
    await Promise.all(
      this.adapters.map((adapter) => adapter.dispose?.() ?? Promise.resolve()),
    );
    this.store.close();
  }
}
