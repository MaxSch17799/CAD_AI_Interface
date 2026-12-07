import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { dirname, join } from "node:path";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { operationSchemas } from "../../core/src/tools";
import type {
  CadAdapter,
  CadSession,
  ToolRequest,
  ToolResult,
  Operation,
} from "../../shared-types/src";

const supported = new Set([
  "get_viewport",
  "pick_face",
  "inspect_reference",
  "measure_references",
  "sketch_face",
  "get_assembly_structure",
  "list_documents",
  "get_model_state",
  "get_selection",
  "build_part",
  "modify_part",
  "inspect_geometry",
  "validate_model",
  "save_native",
  "export_step",
  "create_checkpoint",
  "restore_checkpoint",
  "list_project_parts",
  "open_project_part",
  "import_part",
  "import_reference_step",
  "save_project_part",
  "list_checkpoints",
]);
class WorkerFailure extends Error {
  constructor(
    message: string,
    readonly timedOut = false,
  ) {
    super(message);
  }
}
/** A single STA worker owns typed COM references and document lifetime IDs. */
export class SolidworksAdapter implements CadAdapter {
  id = "solidworks" as const;
  availableOperations(): Operation[] {
    return existsSync(this.runtimePython)
      ? ([...supported] as Operation[])
      : ["list_documents", "get_model_state", "get_selection"];
  }
  private child?: ChildProcessWithoutNullStreams;
  private buffer = "";
  private sequence = 0;
  private recoveryReason?: string;
  private pending = new Map<
    number,
    {
      resolve: (value: unknown) => void;
      reject: (error: Error) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  private readonly runtimePython = join(
    process.env.LOCALAPPDATA || "",
    "CAD Copilot",
    "runtimes",
    "solidworks",
    "Scripts",
    "python.exe",
  );
  constructor(
    private probePath: string,
    private spawnProcess: typeof spawn = spawn,
    private workspace = join(tmpdir(), "cad-solidworks-output"),
    private progress?: (message: string) => void,
  ) {}
  private stop(message: string, timedOut = false) {
    const child = this.child;
    this.child = undefined;
    this.buffer = "";
    this.recoveryReason = message;
    for (const request of this.pending.values()) {
      clearTimeout(request.timer);
      request.reject(new WorkerFailure(message, timedOut));
    }
    this.pending.clear();
    if (child && child.exitCode === null) child.kill();
  }
  private worker() {
    if (this.child) return this.child;
    const modelling = existsSync(this.runtimePython);
    const child = this.spawnProcess(
      modelling ? this.runtimePython : "powershell.exe",
      modelling
        ? [
            "-u",
            join(dirname(this.probePath), "model_worker.py"),
            "--workspace",
            this.workspace,
          ]
        : [
            "-NoProfile",
            "-NonInteractive",
            "-STA",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
            join(dirname(this.probePath), "worker.ps1"),
          ],
      {
        windowsHide: true,
        stdio: ["pipe", "pipe", "pipe"],
        env: { ...process.env, PYTHONUTF8: "1", PYTHONDONTWRITEBYTECODE: "1" },
      },
    ) as ChildProcessWithoutNullStreams;
    this.child = child;
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      if (this.child !== child) return;
      this.buffer += chunk;
      if (Buffer.byteLength(this.buffer) > 8_000_000) {
        this.stop("SOLIDWORKS worker response exceeded 8 MB.");
        return;
      }
      for (;;) {
        const newline = this.buffer.indexOf("\n");
        if (newline < 0) break;
        const line = this.buffer
          .slice(0, newline)
          .replace(/^\uFEFF/, "")
          .trim();
        this.buffer = this.buffer.slice(newline + 1);
        if (!line) continue;
        try {
          const response = JSON.parse(line);
          if (typeof response.progress === "string") {
            this.progress?.(response.progress.slice(0, 1000));
            continue;
          }
          const request = this.pending.get(response.id);
          if (!request) continue;
          clearTimeout(request.timer);
          this.pending.delete(response.id);
          if (typeof response.error === "string")
            request.reject(new Error(response.error));
          else request.resolve(response.result);
        } catch {
          this.stop("SOLIDWORKS worker returned invalid JSON.");
          return;
        }
      }
    });
    // Drain diagnostic output, but do not expose potentially private native paths.
    child.stderr.resume();
    child.on("error", () => {
      if (this.child === child)
        this.stop("SOLIDWORKS inspection worker could not start.");
    });
    child.on("exit", () => {
      if (this.child === child)
        this.stop("SOLIDWORKS worker exited. Check connections again.");
    });
    child.stdin.on("error", () => {
      if (this.child === child) this.stop("SOLIDWORKS worker input closed.");
    });
    return child;
  }
  private call(method: string, request?: ToolRequest): Promise<unknown> {
    const worker = this.worker();
    const id = ++this.sequence;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () =>
          this.stop(
            `SOLIDWORKS ${request?.operation ?? method} timed out. The CAD helper was disconnected; SOLIDWORKS itself was not closed. Reconnect in Connections before continuing. No operation was replayed.`,
            true,
          ),
        ["build_part", "modify_part", "sketch_face"].includes(
          request?.operation ?? "",
        )
          ? 900_000
          : [
                "get_viewport",
                "get_model_state",
                "inspect_geometry",
                "validate_model",
                "get_assembly_structure",
                "export_step",
                "save_native",
                "create_checkpoint",
                "restore_checkpoint",
                "open_project_part",
                "import_part",
                "import_reference_step",
                "save_project_part",
              ].includes(request?.operation ?? "")
            ? 180_000
            : 20_000,
      );
      this.pending.set(id, { resolve, reject, timer });
      worker.stdin.write(JSON.stringify({ id, method, request }) + "\n");
    });
  }
  async probe(): Promise<CadSession[]> {
    if (process.platform !== "win32") return [];
    try {
      const session = (await this.call("probe")) as CadSession;
      if (
        session?.program !== "solidworks" ||
        !session.id?.startsWith("solidworks:") ||
        !Array.isArray(session.documents) ||
        !Array.isArray(session.capabilities) ||
        session.capabilities.some((c) => !Object.hasOwn(operationSchemas, c))
      )
        throw new Error("SOLIDWORKS worker returned an invalid session.");
      if (session.ready) this.recoveryReason = undefined;
      return [session];
    } catch (error) {
      return [
        {
          id: "solidworks:unavailable",
          program: "solidworks",
          label: "SOLIDWORKS",
          installed: false,
          running: false,
          connected: false,
          ready: false,
          capabilities: [],
          documents: [],
          detail: error instanceof Error ? error.message : String(error),
        },
      ];
    }
  }
  async execute(
    request: ToolRequest,
    signal?: AbortSignal,
  ): Promise<ToolResult> {
    if (!supported.has(request.operation))
      return {
        ok: false,
        error: {
          code: "NOT_SUPPORTED",
          message:
            "This operation is not supported by the SOLIDWORKS connector.",
        },
      };
    const parsed = operationSchemas[request.operation].safeParse(
      request.arguments,
    );
    if (!parsed.success)
      return {
        ok: false,
        error: {
          code: "INVALID_ARGUMENTS",
          message: "CAD arguments do not match the permitted operation schema.",
        },
      };
    if (this.recoveryReason)
      return {
        ok: false,
        error: {
          code: "CAD_CONNECTION_LOST",
          message: this.recoveryReason,
        },
      };
    const cancel = () => {
      // Cooperative cancellation only. The transport remains open until the native result.
      this.child?.stdin.write(
        JSON.stringify({ method: "cancel", taskId: request.taskId }) + "\n",
      );
    };
    try {
      const pending = this.call("execute", {
        ...request,
        arguments: parsed.data as Record<string, unknown>,
      });
      signal?.addEventListener("abort", cancel, { once: true });
      if (signal?.aborted) cancel();
      const result = (await pending) as ToolResult;
      if (typeof result?.ok !== "boolean")
        throw new Error("Invalid SOLIDWORKS inspection result.");
      return result;
    } catch (error) {
      return {
        ok: false,
        error: {
          code: [
            "sketch_face",
            "build_part",
            "modify_part",
            "export_step",
            "save_native",
            "create_checkpoint",
            "restore_checkpoint",
            "import_part",
            "import_reference_step",
            "save_project_part",
          ].includes(request.operation)
            ? "OUTCOME_UNKNOWN"
            : error instanceof WorkerFailure && error.timedOut
              ? "INSPECTION_TIMEOUT"
              : error instanceof WorkerFailure
                ? "CAD_CONNECTION_LOST"
                : "INSPECTION_FAILED",
          message: error instanceof Error ? error.message : String(error),
        },
      };
    } finally {
      signal?.removeEventListener("abort", cancel);
    }
  }
  async dispose() {
    this.stop("SOLIDWORKS connector closed.");
  }
}
