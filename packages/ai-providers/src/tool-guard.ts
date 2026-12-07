import type { ToolResult } from "../../shared-types/src";
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`)
      .join(",")}}`;
  return JSON.stringify(value) ?? "null";
}
/** Host call budget and revision-aware repeated-failure admission. */
export class ToolGuard {
  private count = 0;
  private failures = new Map<string, number>();
  private state = "initial";
  stopped = false;
  constructor(private limit = 80) {}
  admit(name: string, args: unknown): ToolResult | undefined {
    this.count++;
    if (this.stopped || this.count > this.limit) {
      this.stopped = true;
      return {
        ok: false,
        error: {
          code: "TOOL_BUDGET",
          message:
            "Tool budget reached. Stop and report completed work and the unresolved next step.",
        },
      };
    }
    if (
      (this.failures.get(`${this.state}:${name}:${canonical(args)}`) ?? 0) >= 3
    ) {
      this.stopped = true;
      return {
        ok: false,
        error: {
          code: "REPEATED_FAILURE",
          message:
            "The same tool failed three times without an observed revision change. Stop and report the obstacle.",
        },
      };
    }
  }
  observe(name: string, args: unknown, result: ToolResult) {
    if (result.error?.code === "OUTCOME_UNKNOWN") {
      this.stopped = true;
      return;
    }
    if (!result.ok) {
      const key = `${this.state}:${name}:${canonical(args)}`;
      this.failures.set(key, (this.failures.get(key) ?? 0) + 1);
      return;
    }
    const data = result.data as { updateStamp?: number } | undefined;
    if (typeof data?.updateStamp === "number")
      this.state = `revision:${data.updateStamp}`;
  }
}
