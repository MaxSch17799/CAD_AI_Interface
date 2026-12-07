import { createHash } from "node:crypto";
import type {
  CadBinding,
  CadIdentity,
  CadWorkflow,
  Operation,
  ToolResult,
} from "../../../packages/shared-types/src";
import {
  checkStage,
  identity,
  sameIdentity,
  workflowSchema,
} from "../../../packages/core/src/cad-workflow";

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`)
      .join(",")}}`;
  return JSON.stringify(value);
}
export function workflowHash(
  w: Pick<CadWorkflow, "spec" | "binding" | "initialIdentity">,
) {
  return createHash("sha256")
    .update(
      canonical({
        spec: w.spec,
        binding: w.binding,
        initialIdentity: w.initialIdentity,
      }),
    )
    .digest("hex");
}
export function assertWorkflow(w: CadWorkflow) {
  workflowSchema.parse(w.spec);
  if (workflowHash(w) !== w.sha256 || w.approvedSha256 !== w.sha256)
    throw new Error("Workflow changed since review. Request a new workflow.");
  if (w.stages.length !== w.spec.stages.length)
    throw new Error("Invalid stage receipts.");
  let unstarted = false;
  for (const stage of w.stages) {
    if (stage.status === "unstarted") unstarted = true;
    else if (
      stage.status !== "verified" ||
      unstarted ||
      !stage.write?.ok ||
      !stage.save?.ok ||
      !stage.checks?.length ||
      stage.checks.some((c) => c.status !== "passed")
    )
      throw new Error(
        "Only unstarted stages after verified, saved milestones can continue. Failed writes are never replayed.",
      );
  }
}
interface WorkflowHost {
  projectId: string;
  signal: AbortSignal;
  execute(
    operation: Operation,
    args: Record<string, unknown>,
    binding: CadBinding,
    expected?: CadIdentity,
  ): Promise<ToolResult>;
  persist(): void;
  progress(label: string): void;
}
/** Caller holds the controller task lock. Every native call still goes through the broker. */
export async function executeWorkflow(w: CadWorkflow, host: WorkflowHost) {
  if (w.status !== "pending" && w.status !== "paused")
    throw new Error(
      "This workflow cannot continue. Failed or interrupted stages are never replayed.",
    );
  assertWorkflow(w);
  w.status = "running";
  host.persist();
  let binding = { ...(w.currentBinding ?? w.binding) };
  let expected = w.lastVerified ?? w.initialIdentity;
  try {
    for (let i = 0; i < w.stages.length; i++) {
      const receipt = w.stages[i]!,
        stage = w.spec.stages[i]!;
      if (receipt.status === "verified") continue;
      if (host.signal.aborted) {
        w.status = w.lastVerified ? "paused" : "failed";
        w.error =
          "Stopped before the next stage; no new native operation started.";
        break;
      }
      if (expected) {
        const state = await host.execute("get_model_state", {}, binding);
        if (!state.ok)
          throw new Error(
            state.error?.message ?? "Could not inspect the stage target.",
          );
        if (!sameIdentity(expected, identity(state.data, host.projectId)))
          throw new Error(
            "The model or configuration changed since the reviewed milestone. Request a new workflow for the current model.",
          );
      } else if (
        binding.documentId !== "__new__" ||
        stage.operation !== "build_part"
      )
        throw new Error("Missing initial native model identity.");
      host.progress(`Stage ${i + 1}/${w.stages.length}: ${stage.title}`);
      receipt.status = "running";
      host.persist();
      receipt.write = await host.execute(
        stage.operation,
        stage.arguments,
        binding,
        expected,
      );
      host.persist(); // A successful write remains successful even if a subsequent check or save fails.
      if (!receipt.write.ok)
        throw new Error(receipt.write.error?.message ?? "Native stage failed.");
      const after = identity(receipt.write.data, host.projectId);
      if (
        expected &&
        (after.modelId !== expected.modelId ||
          after.configuration !== expected.configuration ||
          after.documentId !== expected.documentId)
      )
        throw new Error(
          "Native stage returned a different model or configuration.",
        );
      if (
        binding.documentId !== "__new__" &&
        binding.documentId !== after.documentId
      )
        throw new Error("Native stage returned a different document.");
      binding = {
        sessionId: w.binding.sessionId,
        documentId: after.documentId,
      };
      w.currentBinding = { ...binding };
      // Separate native read verifies the returned operation result before saving a milestone.
      const verified = await host.execute("validate_model", {}, binding, after);
      if (!verified.ok)
        throw new Error(
          verified.error?.message ??
            "Stage inspection failed after its write completed.",
        );
      if (!sameIdentity(after, identity(verified.data, host.projectId)))
        throw new Error("The model changed during stage verification.");
      receipt.checks = checkStage(verified.data, stage.checks);
      host.persist();
      if (receipt.checks.some((c) => c.status !== "passed"))
        throw new Error(
          "Stage geometry did not meet the reviewed checks. Inspect the retained partial model; later stages were not started.",
        );
      host.progress(
        `Stage ${i + 1}/${w.stages.length}: saving verified geometry`,
      );
      receipt.save = await host.execute(
        "save_project_part",
        {},
        binding,
        after,
      );
      host.persist();
      if (!receipt.save.ok)
        throw new Error(
          receipt.save.error?.message ?? "Native milestone save failed.",
        );
      const saved = identity(receipt.save.data, host.projectId);
      if (
        saved.documentId !== after.documentId ||
        saved.modelId !== after.modelId ||
        saved.configuration !== after.configuration ||
        (receipt.save.data as { modified?: boolean }).modified !== false
      )
        throw new Error(
          "The native save did not confirm the same clean project model.",
        );
      receipt.checks = checkStage(receipt.save.data, stage.checks);
      if (receipt.checks.some((c) => c.status !== "passed"))
        throw new Error("Saved geometry failed the stage checks.");
      w.lastVerified = saved;
      expected = saved;
      receipt.status = "verified";
      w.error = undefined;
      host.persist();
      if (
        i < w.stages.length - 1 &&
        (w.spec.pauseBetweenStages || host.signal.aborted)
      ) {
        w.status = "paused";
        break;
      }
    }
    if (w.stages.every((s) => s.status === "verified")) w.status = "completed";
  } catch (error) {
    w.status = "failed";
    w.error = error instanceof Error ? error.message : String(error);
    const running = w.stages.find((s) => s.status === "running");
    if (running) running.status = "failed";
  } finally {
    host.persist();
  }
}
