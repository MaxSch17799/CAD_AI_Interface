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
  CadWorkflow,
  CadAdapter,
  CadBinding,
  Diagnostics,
  Operation,
  Project,
  ToolResult,
  ViewportMarkupInput,
  ViewportMarkupSource,
} from "../../../packages/shared-types/src";
import { markupInputSchema, cleanMarkupPng } from "./viewport-markup";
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
import { ProjectWorkspace, digest } from "./project-workspace";
import {
  workbenchTools,
  isWorkbenchTool,
  executeWorkbench,
  questionInput,
  parseWorkbenchArgs,
} from "./workbench";
import { CadLifecycle, defaultCad } from "./cad-lifecycle";
import { launchCad } from "./cad-launcher";
import {
  workflowTool,
  workflowSchema,
  identity,
} from "../../../packages/core/src/cad-workflow";
import { assertWorkflow, executeWorkflow, workflowHash } from "./cad-workflow";
import {
  inspectDownloadAgreement,
  type DownloadAction,
} from "./download-agreement";
import { fetchPublic } from "./reference-network";
import type { ProjectQuestion } from "../../../packages/shared-types/src";
import { importWorkbook } from "./engineering-tables";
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
    appVersion: "0.10.0",
    python: "Not probed; FreeCAD uses its own embedded Python.",
    timestamp: "",
  };
  private provider: AiProvider;
  private adapters: CadAdapter[];
  private broker: ToolBroker;
  private lifecycle: CadLifecycle;
  private questionWaiters = new Map<string, (answer: string) => void>();
  private preserveQuestionsOnStop = false;
  private diagnosticsRun?: Promise<AppSnapshot>;
  private events: AppEvent[] = [];
  private busy = false;
  private task?: AppSnapshot["task"];
  private approvedPlan?: CadPlan;
  private viewportSelection?: {
    projectId: string;
    binding: CadBinding;
    data: unknown;
  };
  private viewportSnapshot?: {
    projectId: string;
    binding: CadBinding;
    snapshotId: string;
    updateStamp: number;
    configuration?: string;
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
    for (const project of this.projects) {
      new ProjectWorkspace(directory, project.id);
      let recovered = false;
      for (const dispatch of project.nativeDispatches ?? [])
        if (dispatch.state === "dispatched") {
          dispatch.state = "unknown";
          project.recoveryRequired = {
            dispatchId: dispatch.id,
            since: dispatch.startedAt,
            modelId: dispatch.modelId,
            message:
              "The application closed after a native write was dispatched. Its outcome is unknown. Inspect the native model before allowing new plans; no operation was replayed.",
          };
          recovered = true;
        }
      for (const plan of project.cadPlans ?? [])
        if (plan.status === "executing") {
          plan.status = "failed";
          plan.result = {
            ok: false,
            error: {
              code: "OUTCOME_UNKNOWN",
              message:
                "Native plan interrupted by application shutdown. Inspect the model; do not replay this plan.",
            },
          };
          recovered = true;
        }
      for (const q of project.questions ?? [])
        if (q.action?.state === "dispatched") {
          q.action.state = "failed";
          q.action.error =
            "Download interrupted after dispatch. No automatic replay occurred; request a fresh agreement to retry.";
          recovered = true;
        }
      for (const workflow of project.cadWorkflows ?? [])
        if (workflow.status === "running") {
          workflow.status = "interrupted";
          workflow.error =
            "Application closed during a stage. Inspect the retained model and request a new workflow; no stage was replayed.";
          for (const stage of workflow.stages)
            if (stage.status === "running") stage.status = "interrupted";
          recovered = true;
        }
      if (recovered) this.store.save(project);
    }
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
    this.lifecycle = new CadLifecycle(
      async (program) => {
        const adapter = this.adapters.find((a) => a.id === program);
        if (!adapter) throw new Error("CAD adapter unavailable.");
        return adapter.probe();
      },
      launchCad,
      (message) => this.progress(message),
    );
    this.broker = new ToolBroker({
      adapters: this.adapters,
      getSessions: () => this.diagnostics.sessions,
      approve: (a, s) => this.requestApproval(a, s),
      beforeDispatch: (entry, args) => {
        if (!writeOperations.has(entry.operation)) return;
        const p =
          this.projects.find((p) => p.id === this.taskProjectId) ??
          this.project();
        const modelId = this.diagnostics.sessions
          .find((s) => s.id === entry.binding.sessionId)
          ?.documents.find((d) => d.id === entry.binding.documentId)?.modelId;
        p.nativeDispatches = [
          ...(p.nativeDispatches ?? [])
            .filter((d) => d.state !== "settled")
            .slice(-99),
          ...(p.nativeDispatches ?? [])
            .filter((d) => d.state === "settled")
            .slice(-50),
          {
            id: entry.id,
            taskId: entry.taskId,
            operation: entry.operation,
            binding: entry.binding,
            startedAt: entry.startedAt,
            argumentsSha256: digest(JSON.stringify(args)),
            state: "dispatched",
            modelId,
          },
        ];
        this.store.save(p);
      },
      log: (entry) => {
        const project =
          this.projects.find((p) => p.id === this.taskProjectId) ??
          this.project();
        const dispatch = project.nativeDispatches?.find(
          (d) => d.id === entry.id,
        );
        if (dispatch) {
          dispatch.state =
            entry.result.error?.code === "OUTCOME_UNKNOWN"
              ? "unknown"
              : "settled";
          if (dispatch.state === "unknown")
            project.recoveryRequired = {
              dispatchId: dispatch.id,
              since: dispatch.startedAt,
              modelId: dispatch.modelId,
              message:
                "A native write lost its outcome. Inspect the project-owned model before allowing new plans. This operation will not be replayed.",
            };
        }
        if (entry.operation === "inspect_reference")
          this.viewportSelection = entry.result.ok
            ? {
                projectId: project.id,
                binding: { ...entry.binding },
                data: entry.result.data,
              }
            : undefined;
        if (entry.operation === "get_viewport") {
          const view = entry.result.data as
            | {
                snapshotId: string;
                updateStamp: number;
                configuration?: string;
              }
            | undefined;
          this.viewportSnapshot = entry.result.ok
            ? {
                projectId: project.id,
                binding: { ...entry.binding },
                snapshotId: view!.snapshotId,
                updateStamp: view!.updateStamp,
                configuration: view!.configuration,
              }
            : undefined;
        }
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
      if (data.modelId && data.writable && data.projectId === project.id)
        project.targetModelId = data.modelId;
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
    new ProjectWorkspace(this.directory, p.id);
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
  async workbench(name: string, args: Record<string, unknown>) {
    const p = this.project();
    if (this.busy || p.archivedAt)
      throw new Error(
        "Wait for the task to finish and restore this project before editing the workbench.",
      );
    const execute = (signal?: AbortSignal) =>
      ["inspect_archive", "extract_archive"].includes(name)
        ? new ReferenceLibrary(this.directory, p.id).execute(name, args, signal)
        : executeWorkbench(
            new ProjectWorkspace(this.directory, p.id),
            name,
            args,
            signal,
          );
    if (["list_project_documents", "read_project_document"].includes(name))
      return execute();
    return this.localWorkspace(name.replaceAll("_", " "), execute);
  }
  async acknowledgeRecovery(mode: "inspected" | "abandon-new" = "inspected") {
    if (this.busy)
      throw new Error("Wait for the current task before reviewing recovery.");
    const p = this.project(),
      recovery = p.recoveryRequired;
    if (p.archivedAt)
      throw new Error("Restore the project before reviewing recovery.");
    if (!recovery) throw new Error("No native recovery review is pending.");
    const finishReview = (
      resolution: "inspected" | "abandoned-new",
      sessionId: string,
    ) => {
      const dispatch = p.nativeDispatches?.find(
        (d) => d.id === recovery.dispatchId,
      );
      if (dispatch) {
        dispatch.reviewedAt = new Date().toISOString();
        dispatch.resolution = resolution;
      }
      const next = p.nativeDispatches?.find(
        (d) => d.state === "unknown" && !d.reviewedAt,
      );
      p.recoveryRequired = next
        ? {
            dispatchId: next.id,
            since: next.startedAt,
            modelId: next.modelId,
            message:
              "Another interrupted native operation still needs review. No operation was replayed.",
          }
        : undefined;
      this.store.save(p);
      if (
        !p.nativeDispatches?.some(
          (d) =>
            d.state === "unknown" &&
            !d.reviewedAt &&
            d.binding.sessionId === sessionId,
        )
      )
        this.broker.acknowledgeOutcome(sessionId);
      this.publish();
    };
    if (mode === "abandon-new") {
      const dispatch = p.nativeDispatches?.find(
        (d) => d.id === recovery.dispatchId,
      );
      if (!dispatch || dispatch.binding.documentId !== "__new__")
        throw new Error(
          "Only an interrupted new-part operation can be abandoned for a fresh target.",
        );
      const program = dispatch.binding.sessionId.startsWith("solidworks:")
        ? "solidworks"
        : dispatch.binding.sessionId.startsWith("freecad:")
          ? "freecad"
          : undefined;
      if (!program)
        throw new Error("The interrupted CAD application is unknown.");
      return this.localWorkspace(
        "Checking CAD before starting fresh",
        async (signal) => {
          const sessions = await this.lifecycle.ensure(program);
          const ready = sessions.find((s) => s.ready && s.connected);
          if (!ready || signal.aborted)
            throw new Error("No fresh CAD target was selected.");
          this.diagnostics.sessions = [
            ...this.diagnostics.sessions.filter((s) => s.program !== program),
            ...sessions,
          ];
          p.binding = { sessionId: ready.id, documentId: "__new__" };
          p.preferredCad = program;
          delete p.targetModelId;
          delete p.threadId;
          this.viewportSelection = undefined;
          for (const plan of p.cadPlans ?? [])
            if (plan.status === "pending") {
              plan.status = "declined";
              plan.feedback =
                "Discarded when the engineer selected a fresh target after interrupted native work.";
            }
          this.revokeWorkflows(p);
          for (const question of p.questions ?? [])
            if (
              question.status === "pending" ||
              (question.status === "answered" && !question.resumedAt)
            ) {
              question.status = "cancelled";
              question.resumedAt = new Date().toISOString();
            }
          p.decisions.push(
            `Engineer reviewed interrupted new-part dispatch ${recovery.dispatchId} and selected a fresh target at ${new Date().toISOString()}. The partial native part was retained; no operation was replayed or restored.`,
          );
          finishReview("abandoned-new", dispatch.binding.sessionId);
        },
      );
    }
    const session = this.diagnostics.sessions.find(
        (s) => s.id === p.binding?.sessionId,
      ),
      doc = session?.documents.find((d) => d.id === p.binding?.documentId);
    const read = p.operations
      .slice()
      .reverse()
      .find(
        (o) =>
          o.operation === "get_model_state" &&
          o.result.ok &&
          o.startedAt >= recovery.since &&
          JSON.stringify(o.binding) === JSON.stringify(p.binding),
      );
    if (
      !session?.ready ||
      !doc?.writable ||
      doc.projectId !== p.id ||
      !read ||
      (recovery.modelId && doc.modelId !== recovery.modelId)
    )
      throw new Error(
        "Select and inspect the affected project-owned native part in Model details before acknowledging recovery.",
      );
    p.decisions.push(
      `Engineer reviewed interrupted dispatch ${recovery.dispatchId} against model ${doc.modelId ?? doc.id} at ${new Date().toISOString()}. New plans may be reviewed; the interrupted operation is not replayed.`,
    );
    finishReview("inspected", session.id);
  }
  async importWorkbook(bytes: Buffer, title: string) {
    const p = this.project();
    if (p.archivedAt)
      throw new Error("Restore the project before importing a workbook.");
    return this.localWorkspace(
      "Importing engineering table",
      async (signal) => ({
        ok: true,
        data: await importWorkbook(
          new ProjectWorkspace(this.directory, p.id),
          bytes,
          title,
          signal,
        ),
      }),
    );
  }
  private async localWorkspace<T>(
    label: string,
    execute: (signal: AbortSignal) => Promise<T>,
  ) {
    if (this.busy) throw new Error("A task is already running.");
    const p = this.project();
    this.busy = true;
    this.taskProjectId = p.id;
    this.abort = new AbortController();
    this.task = {
      id: randomUUID(),
      projectId: p.id,
      kind: "workspace",
      label,
      startedAt: new Date().toISOString(),
      stopping: false,
    };
    this.publish();
    try {
      return await execute(this.abort.signal);
    } finally {
      this.busy = false;
      this.task = undefined;
      this.taskProjectId = undefined;
      this.publish();
      this.notifyIdle();
    }
  }
  private async askQuestion(
    raw: unknown,
    p: Project,
    action?: DownloadAction,
  ): Promise<ToolResult> {
    const input = questionInput.parse(raw);
    if (new Set(input.options).size !== input.options.length)
      throw new Error("Question options must be distinct.");
    const q: ProjectQuestion = {
      ...input,
      id: randomUUID(),
      createdAt: new Date().toISOString(),
      status: "pending",
      ...(action ? { action } : {}),
    };
    if ((p.questions?.filter((q) => q.status === "pending").length ?? 0) >= 3)
      throw new Error("Answer the pending questions first.");
    p.questions = [...(p.questions ?? []), q];
    this.store.save(p);
    return new Promise((resolve) => {
      const signal = this.abort?.signal;
      const finish = (answer: string) => {
        signal?.removeEventListener("abort", cancel);
        this.questionWaiters.delete(q.id);
        resolve({
          ok: true,
          data: {
            questionId: q.id,
            answer,
            cancelled: q.status !== "answered",
            scope: "Answer to this question only; CAD approval is separate.",
          },
        });
      };
      const cancel = () => {
        if (!this.preserveQuestionsOnStop) q.status = "cancelled";
        this.store.save(p);
        finish("Question cancelled; do not continue the proposed action.");
      };
      this.questionWaiters.set(q.id, finish);
      signal?.addEventListener("abort", cancel, { once: true });
      this.progress("Waiting for your answer; AI processing is paused.");
      this.publish();
      if (signal?.aborted) cancel();
    });
  }
  private async executeAgreement(
    q: ProjectQuestion,
    p: Project,
  ): Promise<ToolResult> {
    const action = q.action;
    if (
      !action ||
      action.state !== "pending" ||
      q.status !== "answered" ||
      q.answer !== "Accept and download"
    )
      return {
        ok: false,
        error: {
          code: "AGREEMENT_DECLINED",
          message: "No approved manufacturer download is pending.",
        },
      };
    action.state = "dispatched";
    this.store.save(p);
    this.publish();
    try {
      const current = await inspectDownloadAgreement(
        action.sourceUrl,
        action.downloadUrl,
        action.name,
        this.abort?.signal,
      );
      if (current.termsSha256 !== action.termsSha256)
        throw new Error(
          "Manufacturer terms changed after review. Request a new agreement card.",
        );
      const downloaded = await fetchPublic(
        action.downloadUrl,
        this.abort?.signal,
        32 * 1024 * 1024,
        0,
        (url) => {
          if (url.href !== action.downloadUrl)
            throw new Error(
              "The approved file redirects. Review its new destination first.",
            );
        },
      );
      if (downloaded.finalUrl !== action.downloadUrl)
        throw new Error(
          "The approved file redirected. Review the new destination before downloading.",
        );
      this.abort?.signal.throwIfAborted();
      const reference = new ReferenceLibrary(this.directory, p.id).add(
        downloaded.bytes,
        action.name,
        action.sourceUrl,
        downloaded.finalUrl,
      );
      action.state = "completed";
      action.referenceId = reference.id;
      this.store.save(p);
      this.publish();
      return {
        ok: true,
        data: { reference, termsSha256: action.termsSha256, questionId: q.id },
      };
    } catch (error) {
      action.state = "failed";
      action.error = error instanceof Error ? error.message : String(error);
      this.store.save(p);
      this.publish();
      return {
        ok: false,
        error: { code: "AGREEMENT_DOWNLOAD_FAILED", message: action.error },
      };
    }
  }
  private async askAgreement(
    args: Record<string, unknown>,
    p: Project,
  ): Promise<ToolResult> {
    const action = await inspectDownloadAgreement(
      String(args.sourceUrl),
      String(args.downloadUrl),
      typeof args.name === "string" ? args.name : undefined,
      this.abort?.signal,
    );
    const answer = await this.askQuestion(
      {
        question: `Accept the manufacturer's terms and download ${action.name}?`,
        details: `Source: ${action.sourceUrl}\nFile: ${action.downloadUrl}\nTerms SHA-256: ${action.termsSha256}\n\n${action.terms}\n\nAccepting authorizes this one file download. It does not grant CAD approval or additional cloud consent.`,
        options: ["Accept and download", "Decline", "Request changes"],
        allowOther: true,
      },
      p,
      action,
    );
    const id = (answer.data as { questionId: string }).questionId;
    return this.executeAgreement(
      p.questions!.find((q) => q.id === id)!,
      p,
    );
  }
  async answerQuestion(id: string, answer: string) {
    const p = this.project(),
      q = p.questions?.find((q) => q.id === id);
    if (!q || q.status === "cancelled" || q.resumedAt || p.archivedAt)
      throw new Error("Question is unavailable or already resumed.");
    const waiter = this.questionWaiters.get(id);
    if (this.busy && !waiter)
      throw new Error(
        "Wait for the active task before resuming this question.",
      );
    answer = answer.trim();
    if (
      !answer ||
      answer.length > 5000 ||
      (!q.allowOther && !q.options.includes(answer))
    )
      throw new Error("Select one of the offered answers.");
    if (q.status === "answered" && q.answer !== answer)
      throw new Error("This answer was already recorded.");
    q.status = "answered";
    q.answer = answer;
    q.answeredAt ??= new Date().toISOString();
    this.store.save(p);
    this.publish();
    if (waiter) {
      q.resumedAt = new Date().toISOString();
      this.store.save(p);
      waiter(answer);
      this.publish();
      return;
    }
    // A restart has no waiting provider request. Resume a fresh turn with the exact receipt.
    q.resumedAt = new Date().toISOString();
    this.store.save(p);
    if (q.action) {
      const result = await this.localWorkspace(
        "Downloading approved reference",
        () => this.executeAgreement(q, p),
      );
      p.messages.push({
        id: randomUUID(),
        role: "system",
        createdAt: new Date().toISOString(),
        text: result.ok
          ? `Manufacturer download completed: ${q.action.name}. The source and agreement receipt are saved with this project.`
          : result.error!.message,
      });
      this.store.save(p);
      this.publish();
      return;
    }
    try {
      await this.send(
        `Continue from recorded question ${q.id}. Question: ${q.question}\nDetails: ${q.details ?? ""}\nMy answer: ${answer}\nThis is only an answer to that question, not blanket CAD approval.`,
      );
    } catch (error) {
      delete q.resumedAt;
      this.store.save(p);
      this.publish();
      throw error;
    }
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
    if (this.diagnosticsRun) return this.diagnosticsRun;
    const run = this.localWorkspace("Checking connections", () =>
      this.probeConnections(),
    ).then(() => this.snapshot());
    this.diagnosticsRun = run;
    try {
      return await run;
    } finally {
      if (this.diagnosticsRun === run) this.diagnosticsRun = undefined;
    }
  }
  private async probeConnections() {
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
    if (!this.abort?.signal.aborted) {
      this.reconnectOwnedTarget(this.project());
      this.applyDefault(this.project());
    }
    this.publish();
    return this.snapshot();
  }
  createProject(name: string) {
    if (this.busy) throw new Error("Finish the active task first.");
    const p = this.newProject(name.trim() || "Untitled project");
    this.projects.unshift(p);
    this.activeId = p.id;
    this.applyDefault(p);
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
    this.reconnectOwnedTarget(this.project());
    this.applyDefault(this.project());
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
    this.project().preferredCad = s.program;
    const document = s.documents.find((d) => d.id === binding.documentId);
    this.project().targetModelId =
      document?.writable && document.projectId === this.project().id
        ? document.modelId
        : undefined;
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
  private applyDefault(p: Project) {
    if (!p.preferredCad && p.binding) {
      if (p.binding.sessionId.startsWith("solidworks:"))
        p.preferredCad = "solidworks";
      else if (p.binding.sessionId.startsWith("freecad:"))
        p.preferredCad = "freecad";
    }
    if (p.binding || p.archivedAt) return;
    const selected = defaultCad(p.preferredCad, this.diagnostics.sessions);
    if (!selected) return;
    p.preferredCad ??= selected.program;
    if (selected.ready && selected.connected) {
      p.binding = { sessionId: selected.id, documentId: "__new__" };
      this.progress(
        `Selected ${selected.label} · new part by default. Change the target in the toolbar at any time.`,
      );
    }
    this.store.save(p);
  }
  private reconnectOwnedTarget(p: Project) {
    if (!p.binding || p.binding.documentId === "__new__" || p.archivedAt)
      return;
    const current = this.diagnostics.sessions.find(
      (s) => s.id === p.binding!.sessionId,
    );
    if (
      current?.ready &&
      current.connected &&
      current.documents.some((d) => d.id === p.binding!.documentId)
    )
      return;
    const historical = p.operations
      .slice()
      .reverse()
      .find((o) => {
        const d = o.result.data as
          | {
              documentId?: string;
              modelId?: string;
              projectId?: string;
              writable?: boolean;
            }
          | undefined;
        return (
          d?.modelId &&
          d.projectId === p.id &&
          d.writable &&
          (d.documentId === p.binding!.documentId ||
            o.binding.documentId === p.binding!.documentId)
        );
      });
    const modelId =
      p.targetModelId ??
      (historical?.result.data as { modelId?: string } | undefined)?.modelId;
    if (!modelId) return;
    const program =
      p.preferredCad ??
      (p.binding.sessionId.startsWith("solidworks:")
        ? "solidworks"
        : p.binding.sessionId.startsWith("freecad:")
          ? "freecad"
          : undefined);
    const matches = this.diagnostics.sessions
      .filter((s) => s.ready && s.connected && s.program === program)
      .flatMap((s) =>
        s.documents
          .filter(
            (d) => d.writable && d.projectId === p.id && d.modelId === modelId,
          )
          .map((d) => ({ s, d })),
      );
    if (matches.length !== 1) return;
    const { s, d } = matches[0]!;
    p.binding = { sessionId: s.id, documentId: d.id };
    p.targetModelId = modelId;
    p.threadId = undefined;
    this.viewportSelection = undefined;
    this.store.save(p);
    this.progress(
      `Reconnected the verified project-owned model in ${s.label}. Old picks are invalid; no native operation was replayed.`,
    );
  }
  private async verifyMarkupSnapshot(
    snapshotId: string,
    projectId: string,
    binding: CadBinding,
  ) {
    if (this.busy)
      throw new Error(
        "Wait for the current task before attaching a model view.",
      );
    const result = await this.runTool("get_viewport", {});
    const current = this.viewportSnapshot;
    if (
      !result.ok ||
      this.project().id !== projectId ||
      !current ||
      current.projectId !== projectId ||
      current.snapshotId !== snapshotId ||
      JSON.stringify(current.binding) !== JSON.stringify(binding) ||
      JSON.stringify(this.project().binding) !== JSON.stringify(binding)
    )
      throw new Error(
        "This captured view is from a different or changed model. Keep it in References, and capture the current face again before sending.",
      );
    return current;
  }
  async saveViewportMarkup(input: ViewportMarkupInput) {
    const args = markupInputSchema.parse(input);
    const project = this.project(),
      binding = project.binding ? { ...project.binding } : undefined;
    if (project.archivedAt || !binding || binding.documentId === "__new__")
      throw new Error(
        "Select an open model in a writable project before attaching a view.",
      );
    const snapshot = await this.verifyMarkupSnapshot(
      args.snapshotId,
      project.id,
      binding,
    );
    let selection: Record<string, unknown> | undefined;
    if (args.reference) {
      const result = await this.runTool("inspect_reference", {
        reference: args.reference,
      });
      if (!result.ok)
        throw new Error(
          result.error?.message ?? "This face is no longer available.",
        );
      selection = result.data as Record<string, unknown>;
      if (selection.snapshotId !== args.snapshotId)
        throw new Error(
          "The selection belongs to another preview. Pick the face again.",
        );
    }
    const png = await cleanMarkupPng(args.pngDataUrl);
    if (
      this.busy ||
      this.project().id !== project.id ||
      JSON.stringify(this.project().binding) !== JSON.stringify(binding) ||
      project.archivedAt
    )
      throw new Error(
        "The project changed while attaching the view. Try again.",
      );
    const source: ViewportMarkupSource = {
      binding,
      snapshotId: snapshot.snapshotId,
      updateStamp: snapshot.updateStamp,
      configuration: snapshot.configuration,
      selection,
      camera: args.camera,
      note: args.note,
      capturedAt: new Date().toISOString(),
    };
    return new ReferenceLibrary(this.directory, project.id).add(
      png,
      `${selection?.label ?? "Model view"} markup`,
      undefined,
      undefined,
      undefined,
      source,
    );
  }
  async send(prompt: string, attachmentIds: string[] = []) {
    if (this.busy) throw new Error("A task is already running.");
    const p = this.project();
    if (
      attachmentIds.length > 4 ||
      new Set(attachmentIds).size !== attachmentIds.length
    )
      throw new Error("Attach up to four distinct model views.");
    if (p.questions?.some((q) => q.status === "pending"))
      throw new Error(
        "Answer or cancel the pending question before sending another prompt.",
      );
    this.applyDefault(p);
    const pendingPlan = p.cadPlans?.find((plan) => plan.status === "pending");
    const pendingWorkflow = p.cadWorkflows?.find((w) => w.status === "pending");
    if (
      !attachmentIds.length &&
      pendingWorkflow &&
      /^(?:i\s+)?approv(?:e|ed)(?:\s+(?:it|the\s+(?:plan|workflow)))?[.!]?$/i.test(
        prompt.trim(),
      )
    )
      return this.reviewWorkflow(pendingWorkflow.id, "approve");
    if (
      !attachmentIds.length &&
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
    let target = this.diagnostics.sessions.find(
      (s) => s.id === p.binding?.sessionId,
    );
    if (
      target?.program === "freecad" &&
      /\b(?:in|using|use|switch\s+to)\s+(?:solid\s?works)\b/i.test(prompt)
    )
      throw new Error(
        "This request names SOLIDWORKS, but this project targets FreeCAD. Select SOLIDWORKS before sending; your request has not been run.",
      );
    let binding = p.binding ? { ...p.binding } : undefined;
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
    const attachments = attachmentIds.map((id) =>
      new ReferenceLibrary(this.directory, p.id).resolve(id),
    );
    for (const { asset } of attachments) {
      if (asset.kind !== "image" || !asset.markupSource)
        throw new Error(
          "Only captured model views may be attached here. Other references are available through the reference tools.",
        );
      if (
        !binding ||
        JSON.stringify(asset.markupSource.binding) !== JSON.stringify(binding)
      )
        throw new Error(
          "An attached view belongs to another CAD target. Remove it or return to its original target.",
        );
    }
    if (attachments.length) {
      await this.verifyMarkupSnapshot(
        attachments[0]!.asset.markupSource!.snapshotId,
        p.id,
        binding!,
      );
      for (const { asset } of attachments) {
        if (
          asset.markupSource!.snapshotId !== this.viewportSnapshot?.snapshotId
        )
          throw new Error(
            "An attached view is from older geometry. Capture it again before sending.",
          );
        const reference = asset.markupSource!.selection?.reference;
        if (reference) {
          const result = await this.runTool("inspect_reference", { reference });
          if (!result.ok)
            throw new Error(
              result.error?.message ?? "Attached face is no longer current.",
            );
        }
      }
      if (
        this.busy ||
        this.project().id !== p.id ||
        p.archivedAt ||
        !p.cloudAllowed
      )
        throw new Error(
          "The project or cloud consent changed. Your attached views were not sent.",
        );
    }
    this.busy = true;
    p.usage = undefined;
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
        ...(attachments.length
          ? {
              attachments: attachments.map(({ asset }) => ({
                assetId: asset.id,
                name: asset.name,
                sha256: asset.sha256,
              })),
            }
          : {}),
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
      const newIntent = !binding || binding.documentId === "__new__";
      const catalog =
        (session?.ready
          ? session.capabilities
          : newIntent
            ? this.adapters
                .find((a) => a.id === p.preferredCad)
                ?.availableOperations?.()
            : []) ?? [];
      const operations = catalog.filter(
        (op) =>
          op !== "get_viewport" &&
          op !== "pick_face" &&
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
        attachedModelViews: attachments.map(({ asset }) => ({
          assetId: asset.id,
          name: asset.name,
          sha256: asset.sha256,
          ...asset.markupSource,
        })),
        markupPolicy:
          "Attached images follow this prompt in order. Freehand marks/text are user instructions in screen coordinates, not constrained CAD geometry or measured dimensions. Use each attachment's verified native selection as its reference; inspect_reference before any proposal. Never infer exact dimensions from pixels. Ask for missing design dimensions or state assumptions in the reviewed plan. Capture/attach does not approve any native change.",
        selectedGeometry:
          this.viewportSelection?.projectId === p.id &&
          JSON.stringify(this.viewportSelection.binding) ===
            JSON.stringify(binding)
            ? this.viewportSelection.data
            : undefined,
        requirements: p.requirements,
        decisions: p.decisions,
        binding,
        targetApplication: session?.label ?? p.preferredCad ?? null,
        connectionPolicy:
          "Research and project tools work independently. For a new-part intent the host starts the preferred CAD application on the first CAD request. No existing document is adopted automatically.",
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
        questionReceipts: p.questions?.slice(-10),
        permissionMode: this.config.mode,
        recentPlans: (p.cadPlans ?? []).slice(-3).map((plan) => ({
          id: plan.id,
          summary: plan.summary,
          operation: plan.operation,
          status: plan.status,
          error: plan.result?.error,
        })),
        recentWorkflows: p.cadWorkflows?.slice(-3).map((w) => ({
          id: w.id,
          summary: w.spec.summary,
          status: w.status,
          stages: w.stages.map((s, i) => ({
            title: w.spec.stages[i]?.title,
            status: s.status,
            checks: s.checks,
          })),
          error: w.error,
        })),
        workflowPolicy:
          "For complex native part modelling prefer propose_cad_workflow: small verifiable stages with absolute volume/size tolerances and native saves. A paused workflow continues only through its Continue button. Failed/interrupted stages cannot be replayed; inspect and propose remaining work against current geometry.",
      });
      const initialContext = JSON.stringify({
        conversation: p.messages.slice(0, -2).slice(-12),
      });
      const viewedReferences = new Map<string, ToolResult>();
      const tools = [
        ...workbenchTools,
        ...referenceTools,
        ...discoverTools(operations),
      ];
      if (
        this.config.mode !== "ask" &&
        p.preferredCad === "solidworks" &&
        targetDocument?.kind !== "assembly" &&
        [
          "build_part",
          "modify_part",
          "validate_model",
          "save_project_part",
        ].every((op) => operations.includes(op as Operation))
      )
        tools.unshift(workflowTool);
      if (this.config.mode === "plan" || this.config.mode === "advanced") {
        const proposal = proposalTool(operations);
        if (proposal) tools.unshift(proposal);
      }
      let proposalMade = false;
      await this.provider.run(
        {
          prompt,
          images: attachments.map(({ bytes }) => ({
            imageUrl: `data:image/png;base64,${bytes.toString("base64")}`,
          })),
          cwd: this.directory,
          model: this.config.model || undefined,
          effort: this.config.effort || undefined,
          threadId: p.threadId,
          context,
          initialContext,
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
          else if (event.type === "context_reset") viewedReferences.clear();
          else if (event.type === "progress") this.progress(event.message);
          else if (event.type === "usage") {
            p.usage = event.tokens;
            this.publish();
          } else if (event.type === "error") this.progress(event.message);
        },
        async (name, args) => {
          if (!proposalMade && isWorkbenchTool(name)) {
            try {
              args = parseWorkbenchArgs(name, args);
            } catch (error) {
              return {
                ok: false,
                error: {
                  code: "INVALID_ARGUMENTS",
                  message:
                    error instanceof Error ? error.message : String(error),
                },
              };
            }
            if (name === "import_reference_table") {
              try {
                const source = new ReferenceLibrary(
                  this.directory,
                  p.id,
                ).resolve(String(args.assetId));
                return {
                  ok: true,
                  data: await importWorkbook(
                    new ProjectWorkspace(this.directory, p.id),
                    source.bytes,
                    String(args.title).slice(0, 160),
                    this.abort?.signal,
                  ),
                };
              } catch (error) {
                return {
                  ok: false,
                  error: {
                    code: "TABLE_IMPORT_FAILED",
                    message:
                      error instanceof Error ? error.message : String(error),
                  },
                };
              }
            }
            if (name === "request_decision") return this.askQuestion(args, p);
            if (name === "download_agreement_reference")
              return this.askAgreement(args, p);
            return executeWorkbench(
              new ProjectWorkspace(this.directory, p.id),
              name,
              args,
              this.abort?.signal,
            );
          }
          if (isReferenceTool(name) && !proposalMade) {
            const library = new ReferenceLibrary(this.directory, p.id);
            const crop = args.crop as
              | { x?: unknown; y?: unknown; width?: unknown; height?: unknown }
              | undefined;
            const viewKey =
              name === "view_reference"
                ? JSON.stringify({
                    assetId: args.assetId,
                    page: args.page ?? 1,
                    crop: crop
                      ? {
                          x: crop.x,
                          y: crop.y,
                          width: crop.width,
                          height: crop.height,
                        }
                      : null,
                  })
                : undefined;
            if (viewKey && viewedReferences.has(viewKey)) {
              try {
                library.resolve(String(args.assetId));
                this.progress(
                  "Reusing the immutable reference view already supplied in this turn.",
                );
                return viewedReferences.get(viewKey)!;
              } catch (error) {
                return {
                  ok: false,
                  error: {
                    code: "REFERENCE_CHANGED",
                    message:
                      error instanceof Error ? error.message : String(error),
                  },
                };
              }
            }
            const result = await library.execute(
              name,
              args,
              this.abort?.signal,
            );
            if (viewKey && result.ok && viewedReferences.size < 20)
              viewedReferences.set(viewKey, {
                ok: true,
                data: {
                  ...(result.data as Record<string, unknown>),
                  visionAlreadyProvided: true,
                  notice:
                    "The exact image for this immutable view was already provided earlier in this turn; use that earlier vision input.",
                },
              });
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
          if (
            p.recoveryRequired &&
            (name === "propose_cad_plan" ||
              name === "propose_cad_workflow" ||
              writeOperations.has(name as Operation))
          )
            return {
              ok: false,
              error: {
                code: "RECOVERY_REQUIRED",
                message: p.recoveryRequired.message,
              },
            };
          if (
            newIntent &&
            p.preferredCad &&
            (!target?.ready || !target.connected)
          ) {
            try {
              const sessions = await this.lifecycle.ensure(p.preferredCad);
              if (this.abort?.signal.aborted)
                return {
                  ok: false,
                  error: {
                    code: "CANCELLED",
                    message: "Cancelled before CAD admission.",
                  },
                };
              this.diagnostics.sessions = [
                ...this.diagnostics.sessions.filter(
                  (s) => s.program !== p.preferredCad,
                ),
                ...sessions,
              ];
              target = sessions.find((s) => s.ready && s.connected);
              if (!target) throw new Error("CAD did not become ready.");
              binding = { sessionId: target.id, documentId: "__new__" };
              p.binding = { ...binding };
              this.store.save(p);
              this.publish();
            } catch (error) {
              return {
                ok: false,
                error: {
                  code: "CAD_STARTUP_FAILED",
                  message:
                    error instanceof Error ? error.message : String(error),
                },
              };
            }
          }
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
            name === "propose_cad_workflow" ||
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
              const result =
                name === "propose_cad_workflow"
                  ? await this.proposeWorkflow(args, binding, p, taskId)
                  : await this.proposePlan(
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
  private revokeWorkflows(project: Project) {
    for (const w of project.cadWorkflows ?? [])
      if (w.status === "pending" || w.status === "paused") {
        w.status = "declined";
        w.feedback =
          "Remaining stages revoked by a newer plan or fresh target.";
      }
  }
  private async proposeWorkflow(
    raw: unknown,
    binding: CadBinding,
    project: Project,
    taskId: string,
  ): Promise<ToolResult> {
    const spec = workflowSchema.parse(raw);
    const session = this.diagnostics.sessions.find(
      (s) => s.id === binding.sessionId,
    );
    if (
      this.config.mode === "ask" ||
      session?.program !== "solidworks" ||
      !session.ready ||
      ![
        "build_part",
        "modify_part",
        "get_model_state",
        "validate_model",
        "save_project_part",
      ].every((op) => session.capabilities.includes(op as Operation)) ||
      session.documents.find((d) => d.id === binding.documentId)?.kind ===
        "assembly"
    )
      throw new Error(
        "Staged workflows require a ready SOLIDWORKS part target and modelling permission.",
      );
    if (
      (binding.documentId === "__new__") !==
      (spec.stages[0]!.operation === "build_part")
    )
      throw new Error(
        "Use build_part first for a new target, or modify_part for an existing owned part.",
      );
    let initialIdentity;
    if (binding.documentId !== "__new__") {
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
      initialIdentity = identity(state.data, project.id);
    }
    this.revokeWorkflows(project);
    for (const plan of project.cadPlans ?? [])
      if (plan.status === "pending") {
        plan.status = "declined";
        plan.feedback = "Superseded by a staged workflow.";
      }
    const workflow: CadWorkflow = {
      id: randomUUID(),
      spec,
      binding: { ...binding },
      initialIdentity,
      sha256: "",
      createdAt: new Date().toISOString(),
      status: "pending",
      stages: spec.stages.map(() => ({ status: "unstarted" })),
    };
    workflow.sha256 = workflowHash(workflow);
    project.cadWorkflows = [...(project.cadWorkflows ?? []), workflow].slice(
      -20,
    );
    this.store.save(project);
    this.progress(
      "Staged workflow ready for review. Approval includes geometry checks and native saves; no stage has started.",
    );
    this.publish();
    return {
      ok: true,
      data: {
        status: "awaiting_approval",
        workflowId: workflow.id,
        message:
          "Review buttons are displayed. End this turn; approval runs the exact stored stages without another AI turn.",
      },
    };
  }
  async reviewWorkflow(
    id: string,
    decision: "approve" | "continue" | "decline" | "changes",
    feedback?: string,
    expectedStage?: number,
  ) {
    if (this.busy)
      throw new Error("Wait for the current task before reviewing a workflow.");
    const p = this.project(),
      w = p.cadWorkflows?.find((w) => w.id === id);
    if (p.archivedAt)
      throw new Error("Restore the project before continuing work.");
    if (!w || !["pending", "paused"].includes(w.status))
      throw new Error(
        "This workflow is no longer waiting for review. Failed stages cannot be replayed.",
      );
    if (decision === "decline" || decision === "changes") {
      if (decision === "changes" && !feedback?.trim())
        throw new Error("Describe the requested changes.");
      w.status = decision === "changes" ? "changes_requested" : "declined";
      w.feedback = feedback?.trim();
      this.store.save(p);
      this.publish();
      if (decision === "changes")
        await this.send(
          `Inspect current geometry and propose a revised staged workflow for remaining work: ${w.spec.summary}\nRequested changes: ${w.feedback}\nPrevious remaining stages are revoked. Do not repeat completed features.`,
        );
      return;
    }
    if (p.recoveryRequired) throw new Error(p.recoveryRequired.message);
    if (this.config.mode === "ask")
      throw new Error("Choose Plan first before running a workflow.");
    if ((decision === "approve") !== (w.status === "pending"))
      throw new Error(
        "Use Continue for a paused workflow; approval is single use.",
      );
    if (
      decision === "continue" &&
      expectedStage !== w.stages.findIndex((s) => s.status === "unstarted")
    )
      throw new Error(
        "This Continue action belongs to an earlier milestone. Review the current stage before continuing.",
      );
    if (
      JSON.stringify(p.binding) !==
      JSON.stringify(w.currentBinding ?? w.binding)
    )
      throw new Error(
        "The CAD target changed. Request a new workflow for the selected target.",
      );
    const session = this.diagnostics.sessions.find(
      (s) => s.id === w.binding.sessionId,
    );
    if (
      !session?.ready ||
      !session.connected ||
      session.program !== "solidworks"
    )
      throw new Error(
        "The reviewed native session is unavailable. Reconnect and request a new workflow; it will not migrate to another session.",
      );
    if (workflowHash(w) !== w.sha256)
      throw new Error("Workflow changed since review. Request a replacement.");
    if (decision === "approve") {
      w.approvedSha256 = w.sha256;
      w.approvedAt = new Date().toISOString();
    }
    assertWorkflow(w);
    this.busy = true;
    this.taskProjectId = p.id;
    this.abort = new AbortController();
    this.task = {
      id: randomUUID(),
      projectId: p.id,
      kind: "cad",
      label: "Running reviewed CAD workflow",
      startedAt: new Date().toISOString(),
      stopping: false,
    };
    this.publish();
    try {
      await executeWorkflow(w, {
        projectId: p.id,
        signal: this.abort.signal,
        persist: () => {
          this.store.save(p);
          this.publish();
        },
        progress: (label) => {
          if (this.task) this.task.label = label;
          this.progress(label);
          this.publish();
        },
        execute: async (operation, args, binding, expected) => {
          if (p.recoveryRequired && writeOperations.has(operation))
            return {
              ok: false,
              error: {
                code: "RECOVERY_REQUIRED",
                message: p.recoveryRequired.message,
              },
            };
          const parsed = operationSchemas[operation].parse(args) as Record<
            string,
            unknown
          >;
          // A single broker approval covers only this exact command in the immutable reviewed workflow.
          if (writeOperations.has(operation))
            this.approvedPlan = {
              id: w.id,
              summary: w.spec.summary,
              operation,
              arguments: parsed,
              binding: { ...binding },
              createdAt: w.createdAt,
              status: "executing",
            };
          try {
            const result = await this.broker.execute(
              operation,
              parsed,
              binding,
              this.task!.id,
              "plan",
              this.abort!.signal,
              p.id,
              expected?.updateStamp,
              expected?.configuration,
            );
            this.adoptResult(result, { ...binding }, p);
            return result;
          } finally {
            this.approvedPlan = undefined;
          }
        },
      });
      p.messages.push({
        id: randomUUID(),
        role: "assistant",
        text:
          w.status === "completed"
            ? `Workflow completed: ${w.spec.summary}\n\nAll stages passed the reviewed geometry checks and were saved natively.`
            : w.status === "paused"
              ? `Saved milestone verified. Review the model, then choose Continue with stage ${w.stages.filter((s) => s.status === "verified").length + 1}.`
              : `Workflow stopped: ${w.error}\n\nCompleted stages and the partial model are retained. Failed operations will not be replayed.`,
        createdAt: new Date().toISOString(),
      });
    } finally {
      this.busy = false;
      this.task = undefined;
      this.taskProjectId = undefined;
      this.approvedPlan = undefined;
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
    this.revokeWorkflows(project);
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
    if (project.recoveryRequired)
      throw new Error(project.recoveryRequired.message);
    const oldSession = this.diagnostics.sessions.find(
      (s) => s.id === plan.binding.sessionId,
    );
    if (
      plan.binding.documentId === "__new__" &&
      (!oldSession?.ready || !oldSession.connected)
    ) {
      const program =
        project.preferredCad ??
        (plan.binding.sessionId.startsWith("solidworks:")
          ? "solidworks"
          : plan.binding.sessionId.startsWith("freecad:")
            ? "freecad"
            : undefined);
      if (!program)
        throw new Error(
          "Select a CAD application before approving this new-part plan.",
        );
      await this.localWorkspace(
        "Preparing approved new-part target",
        async () => {
          const sessions = await this.lifecycle.ensure(program),
            ready = sessions.find((s) => s.ready && s.connected);
          if (!ready?.capabilities.includes(plan.operation))
            throw new Error(
              "The restarted CAD connection cannot execute this plan. Request a revised plan.",
            );
          if (this.abort?.signal.aborted)
            throw new Error("Cancelled before native plan dispatch.");
          this.diagnostics.sessions = [
            ...this.diagnostics.sessions.filter((s) => s.program !== program),
            ...sessions,
          ];
          plan.binding = { sessionId: ready.id, documentId: "__new__" };
          project.binding = { ...plan.binding };
          this.viewportSelection = undefined;
          this.store.save(project);
        },
      );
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
    if (this.project().recoveryRequired && writeOperations.has(operation))
      return {
        ok: false,
        error: {
          code: "RECOVERY_REQUIRED",
          message: this.project().recoveryRequired!.message,
        },
      };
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
    this.preserveQuestionsOnStop = true;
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
