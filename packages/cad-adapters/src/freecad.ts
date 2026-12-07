import { existsSync, readdirSync } from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type {
  CadAdapter,
  CadSession,
  ToolRequest,
  ToolResult,
  Operation,
} from "../../shared-types/src";
const execFileAsync = promisify(execFile);
export class FreecadAdapter implements CadAdapter {
  id = "freecad" as const;
  availableOperations(): Operation[] {
    return [
      "list_documents",
      "get_model_state",
      "get_selection",
      "create_mounting_plate",
      "set_plate_length",
      "validate_plate",
      "export_step",
      "create_checkpoint",
      "restore_checkpoint",
    ];
  }
  constructor(private options: { url: string; token: string }) {
    const u = new URL(options.url);
    if (
      u.protocol !== "http:" ||
      !["127.0.0.1", "localhost", "[::1]"].includes(u.hostname) ||
      u.username ||
      u.password ||
      u.pathname !== "/" ||
      u.search ||
      u.hash
    )
      throw new Error("FreeCAD bridge must be a loopback HTTP origin.");
  }
  private async request(path: string, body?: unknown): Promise<unknown> {
    const response = await fetch(new URL(path, this.options.url), {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: `Bearer ${this.options.token}`,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(body ? 180000 : 4000),
      redirect: "error",
    });
    const value = await response.text();
    if (value.length > 8_000_000)
      throw new Error("Bridge response exceeded 8 MB.");
    const parsed = JSON.parse(value) as {
      ok?: boolean;
      error?: { code?: string; message?: string };
    };
    if (!response.ok) {
      // An authenticated structured rejection has a known not-started outcome.
      if (body && parsed.ok === false && typeof parsed.error?.code === "string")
        return parsed;
      throw new Error(
        `FreeCAD bridge returned HTTP ${response.status}: ${parsed.error?.message ?? "Check its token and diagnostics."}`,
      );
    }
    return parsed;
  }
  async probe(): Promise<CadSession[]> {
    try {
      const data = (await this.request("/health")) as Record<string, unknown>;
      const session = (data.session ??
        (data.data as Record<string, unknown>)?.session ??
        data.data ??
        data) as CadSession & { protocolVersion?: string };
      if (
        !session.id?.startsWith("freecad:") ||
        session.protocolVersion !== "1.0" ||
        session.program !== "freecad" ||
        !Array.isArray(session.documents) ||
        !Array.isArray(session.capabilities)
      )
        throw new Error("Incompatible FreeCAD bridge protocol.");
      return [session];
    } catch (error) {
      let installed = false;
      for (const base of [
        "C:/Program Files",
        `${process.env.LOCALAPPDATA}/Programs`,
      ]) {
        try {
          installed ||= readdirSync(base).some((p) => /^FreeCAD/i.test(p));
        } catch {
          /* missing root */
        }
      }
      let running = false;
      try {
        const r = await execFileAsync(
          "powershell.exe",
          [
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            "[bool](Get-Process -Name FreeCAD -ErrorAction SilentlyContinue)",
          ],
          { windowsHide: true, timeout: 5000 },
        );
        running = r.stdout.trim() === "True";
      } catch {
        /* no process probe */
      }
      return [
        {
          id: "freecad:unavailable",
          program: "freecad",
          label: "FreeCAD",
          installed,
          running,
          connected: false,
          ready: false,
          capabilities: [],
          documents: [],
          detail: error instanceof Error ? error.message : "Bridge unavailable",
        },
      ];
    }
  }
  async execute(request: ToolRequest): Promise<ToolResult> {
    try {
      const r = (await this.request("/execute", request)) as ToolResult;
      if (typeof r.ok !== "boolean")
        throw new Error("Invalid bridge response.");
      return r;
    } catch (error) {
      return {
        ok: false,
        error: {
          code: "OUTCOME_UNKNOWN",
          message: `Communication failed; native operation outcome is unknown. Inspect FreeCAD before retrying. ${error instanceof Error ? error.message : String(error)}`,
        },
      };
    }
  }
}
