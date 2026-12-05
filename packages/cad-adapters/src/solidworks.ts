import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { dirname, join } from "node:path";
import type {
  CadAdapter,
  CadSession,
  ToolRequest,
  ToolResult,
} from "../../shared-types/src";

/** A single STA worker owns typed COM references and document lifetime IDs. */
export class SolidworksAdapter implements CadAdapter {
  id = "solidworks" as const;
  private child?: ChildProcessWithoutNullStreams;
  private buffer = "";
  private sequence = 0;
  private pending = new Map<
    number,
    {
      resolve: (value: unknown) => void;
      reject: (error: Error) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  constructor(
    private probePath: string,
    private spawnProcess: typeof spawn = spawn,
  ) {}
  private stop(message: string) {
    const child = this.child;
    this.child = undefined;
    this.buffer = "";
    for (const request of this.pending.values()) {
      clearTimeout(request.timer);
      request.reject(new Error(message));
    }
    this.pending.clear();
    if (child && child.exitCode === null) child.kill();
  }
  private worker() {
    if (this.child) return this.child;
    const child = this.spawnProcess(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-STA",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        join(dirname(this.probePath), "worker.ps1"),
      ],
      { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] },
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
        this.stop(
          "SOLIDWORKS inspection worker exited. Check connections again.",
        );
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
            "SOLIDWORKS API timed out. Dismiss any native modal dialog, then check connections.",
          ),
        20_000,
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
        session.capabilities.some(
          (c) =>
            !["list_documents", "get_model_state", "get_selection"].includes(c),
        )
      )
        throw new Error("SOLIDWORKS worker returned an invalid session.");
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
  async execute(request: ToolRequest): Promise<ToolResult> {
    if (
      !["list_documents", "get_model_state", "get_selection"].includes(
        request.operation,
      )
    )
      return {
        ok: false,
        error: {
          code: "NOT_SUPPORTED",
          message:
            "SOLIDWORKS modelling is not enabled. This connector supports native inspection.",
        },
      };
    if (Object.keys(request.arguments).length)
      return {
        ok: false,
        error: {
          code: "INVALID_ARGUMENTS",
          message: "Inspection arguments must be empty.",
        },
      };
    try {
      const result = (await this.call("execute", request)) as ToolResult;
      if (typeof result?.ok !== "boolean")
        throw new Error("Invalid SOLIDWORKS inspection result.");
      return result;
    } catch (error) {
      return {
        ok: false,
        error: {
          code: "INSPECTION_FAILED",
          message: error instanceof Error ? error.message : String(error),
        },
      };
    }
  }
  async dispose() {
    this.stop("SOLIDWORKS connector closed.");
  }
}
