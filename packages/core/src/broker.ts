import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import type {
  Approval,
  CadAdapter,
  CadBinding,
  CadSession,
  Operation,
  OperationRecord,
  PermissionMode,
  ToolResult,
} from "../../shared-types/src";
import { operationSchemas, writeOperations } from "./tools";
export interface BrokerOptions {
  adapters: CadAdapter[];
  getSessions: () => CadSession[];
  approve: (
    approval: Approval,
    signal: AbortSignal,
  ) => Promise<boolean | { allow: boolean; feedback?: string }>;
  log: (entry: OperationRecord) => void;
  beforeDispatch?: (
    entry: Omit<OperationRecord, "result">,
    args: Record<string, unknown>,
  ) => void;
}
export class ToolBroker {
  private active = false;
  private uncertain = new Set<string>();
  constructor(private options: BrokerOptions) {}
  acknowledgeOutcome(sessionId: string) {
    this.uncertain.delete(sessionId);
  }
  async execute(
    operation: Operation,
    args: unknown,
    binding: CadBinding,
    taskId: string,
    mode: PermissionMode,
    signal: AbortSignal,
    projectId?: string,
    expectedUpdateStamp?: number,
    expectedConfiguration?: string,
  ): Promise<ToolResult> {
    binding = { ...binding };
    const fail = (code: string, message: string): ToolResult => ({
      ok: false,
      error: { code, message },
    });
    if (signal.aborted)
      return fail("CANCELLED", "Operation cancelled before admission.");
    if (this.active)
      return fail("BUSY", "Another CAD operation is in progress.");
    const schema = Object.hasOwn(operationSchemas, operation)
      ? operationSchemas[operation]
      : undefined;
    if (!schema) return fail("UNKNOWN_TOOL", "Unsupported CAD operation.");
    const parsed = schema.safeParse(args);
    if (!parsed.success) return fail("INVALID_ARGUMENTS", parsed.error.message);
    const session = this.options
      .getSessions()
      .find((s) => s.id === binding.sessionId);
    if (!session?.ready)
      return fail(
        "NOT_READY",
        "The bound CAD session is not ready. Run diagnostics and reconnect.",
      );
    if (!session.capabilities.includes(operation))
      return fail(
        "NOT_SUPPORTED",
        "This adapter does not support this operation.",
      );
    if (
      binding.documentId === "__new__" &&
      ![
        "list_documents",
        "create_mounting_plate",
        "build_part",
        "import_reference_step",
        "list_project_parts",
        "open_project_part",
        "list_checkpoints",
        "restore_checkpoint",
      ].includes(operation)
    )
      return fail("DOCUMENT_REQUIRED", "Select an existing document first.");
    if (
      binding.documentId !== "__new__" &&
      !session.documents.some((d) => d.id === binding.documentId)
    )
      return fail("STALE_DOCUMENT", "The bound document is no longer open.");
    if (this.uncertain.has(session.id) && writeOperations.has(operation))
      return fail(
        "OUTCOME_UNKNOWN",
        "A previous operation lost communication. Inspect the document and restart the bridge before further modifications.",
      );
    const adapter = this.options.adapters.find((a) => a.id === session.program);
    if (!adapter) return fail("NO_ADAPTER", "CAD adapter unavailable.");
    this.active = true;
    let startedAt: string | undefined;
    const operationId = randomUUID();
    let startedTick: number | undefined;
    try {
      if (writeOperations.has(operation)) {
        if (mode === "ask")
          return fail(
            "READ_ONLY",
            "Ask only mode permits inspection. Choose Plan first or Automatic to modify CAD.",
          );
        if (mode !== "automatic") {
          const approved = await this.options.approve(
            {
              id: randomUUID(),
              operation,
              arguments: parsed.data as Record<string, unknown>,
              binding: { ...binding },
            },
            signal,
          );
          const allow =
            typeof approved === "boolean" ? approved : approved.allow;
          if (!allow || signal.aborted)
            return fail(
              typeof approved === "object" && approved.feedback
                ? "CHANGES_REQUESTED"
                : "DECLINED",
              typeof approved === "object" && approved.feedback
                ? `Revise the plan before requesting a new approval: ${approved.feedback}`
                : "CAD operation was declined or cancelled.",
            );
        }
      }
      if (signal.aborted)
        return fail("CANCELLED", "Operation cancelled before execution.");
      const request = {
        operation,
        arguments: parsed.data as Record<string, unknown>,
        binding: { ...binding },
        taskId,
        ...(adapter.id === "solidworks" && projectId ? { projectId } : {}),
        ...(adapter.id === "solidworks" && expectedUpdateStamp !== undefined
          ? { expectedUpdateStamp }
          : {}),
        ...(adapter.id === "solidworks" && expectedConfiguration !== undefined
          ? { expectedConfiguration }
          : {}),
      };
      // Do not abort transport after native execution starts: wait for its outcome, then stop subsequent calls.
      const dispatchTime = new Date().toISOString();
      this.options.beforeDispatch?.(
        {
          id: operationId,
          taskId,
          operation,
          binding: { ...binding },
          startedAt: dispatchTime,
        },
        request.arguments,
      );
      startedAt = dispatchTime;
      startedTick = performance.now();
      const result = await adapter.execute(request, signal);
      if (result.error?.code === "OUTCOME_UNKNOWN")
        this.uncertain.add(session.id);
      this.options.log({
        id: operationId,
        taskId,
        operation,
        binding: { ...binding },
        startedAt,
        completedAt: new Date().toISOString(),
        durationMs: Math.max(0, performance.now() - startedTick),
        result:
          operation === "get_viewport" && result.ok
            ? {
                ok: true,
                data: Object.fromEntries(
                  Object.entries(
                    (result.data ?? {}) as Record<string, unknown>,
                  ).filter(
                    ([key]) => !["faces", "edges", "bodies"].includes(key),
                  ),
                ),
              }
            : operation === "pick_face" && result.ok
              ? {
                  ok: true,
                  data: {
                    ...(result.data as object),
                    face: (result.data as { face?: { id: string } })?.face
                      ? {
                          id: (result.data as { face: { id: string } }).face.id,
                        }
                      : null,
                  },
                }
              : result,
      });
      return result;
    } catch (error) {
      const result = fail(
        startedAt && writeOperations.has(operation)
          ? "OUTCOME_UNKNOWN"
          : "EXECUTION_ERROR",
        error instanceof Error ? error.message : String(error),
      );
      if (result.error?.code === "OUTCOME_UNKNOWN")
        this.uncertain.add(session.id);
      this.options.log({
        id: operationId,
        taskId,
        operation,
        binding: { ...binding },
        startedAt: startedAt ?? new Date().toISOString(),
        completedAt: new Date().toISOString(),
        ...(startedTick !== undefined
          ? { durationMs: Math.max(0, performance.now() - startedTick) }
          : {}),
        result,
      });
      return result;
    } finally {
      this.active = false;
    }
  }
}
