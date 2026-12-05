import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type {
  CadAdapter,
  CadSession,
  ToolRequest,
  ToolResult,
} from "../../shared-types/src";
const run = promisify(execFile);
export class SolidworksAdapter implements CadAdapter {
  id = "solidworks" as const;
  constructor(private probePath: string) {}
  async probe(): Promise<CadSession[]> {
    if (process.platform !== "win32") return [];
    try {
      const { stdout } = await run(
        "powershell.exe",
        [
          "-NoProfile",
          "-NonInteractive",
          "-STA",
          "-ExecutionPolicy",
          "Bypass",
          "-File",
          this.probePath,
        ],
        { windowsHide: true, timeout: 15000, maxBuffer: 2_000_000 },
      );
      return [JSON.parse(stdout.replace(/^\uFEFF/, "")) as CadSession];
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
    if (request.operation !== "list_documents")
      return {
        ok: false,
        error: {
          code: "NOT_SUPPORTED",
          message:
            "SOLIDWORKS modelling is not implemented. Run the compatibility probe first.",
        },
      };
    const session = (await this.probe()).find(
      (s) => s.id === request.binding.sessionId,
    );
    return session?.ready
      ? { ok: true, data: { documents: session.documents } }
      : {
          ok: false,
          error: {
            code: "DISCONNECTED",
            message: "Bound SOLIDWORKS process is unavailable.",
          },
        };
  }
}
