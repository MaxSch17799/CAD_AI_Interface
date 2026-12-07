import { it, expect } from "vitest";
import {
  executeWorkflow,
  workflowHash,
} from "../apps/desktop/main/cad-workflow";
import { workflowSchema } from "../packages/core/src/cad-workflow";
import type {
  CadWorkflow,
  Operation,
  ToolResult,
} from "../packages/shared-types/src";

export const stagedSpec = {
  summary: "Build a plate, then drill a blind hole; verify both milestones.",
  pauseBetweenStages: true,
  stages: [
    {
      title: "Plate",
      operation: "build_part",
      arguments: {
        name: "StagedPlate",
        steps: [
          { action: "box", name: "Base", width: 100, height: 80, depth: 5 },
        ],
      },
      checks: {
        bodyCount: 1,
        volumeMm3: { expected: 40000, tolerance: 0.01 },
        sizeMm: { expected: [100, 80, 5], tolerance: 0.001 },
      },
    },
    {
      title: "Blind hole",
      operation: "modify_part",
      arguments: {
        steps: [
          {
            action: "hole",
            name: "Hole",
            diameter: 10,
            face: "+z",
            center: [25, 30, 5],
            depth: 2,
          },
        ],
      },
      checks: {
        bodyCount: 1,
        volumeMm3: { expected: 40000 - 50 * Math.PI, tolerance: 0.01 },
      },
    },
  ],
};
function fixture() {
  const spec = workflowSchema.parse(stagedSpec);
  const w: CadWorkflow = {
    id: "fixture",
    spec,
    binding: { sessionId: "solidworks:test", documentId: "__new__" },
    createdAt: "now",
    sha256: "",
    status: "pending",
    stages: spec.stages.map(() => ({ status: "unstarted" })),
  };
  w.sha256 = workflowHash(w);
  w.approvedSha256 = w.sha256;
  const abort = new AbortController();
  const calls: Operation[] = [];
  const state = {
    documentId: "owned",
    modelId: "model",
    writable: true,
    projectId: "project",
    configuration: "Default",
    updateStamp: 1,
    modified: false,
    solidBodies: [{ volumeMm3: 40000 }],
    massProperties: { bounding_box_mm: { size_mm: [100, 80, 5] } },
    validation: { passed: true },
  };
  const host = {
    projectId: "project",
    signal: abort.signal,
    persist() {},
    progress() {},
    async execute(op: Operation): Promise<ToolResult> {
      calls.push(op);
      if (op === "modify_part") {
        state.updateStamp++;
        state.solidBodies[0]!.volumeMm3 = 40000 - 50 * Math.PI;
      }
      return { ok: true, data: structuredClone(state) };
    },
  };
  return { w, host, calls, state, abort };
}
it("pauses only after a checked native save, then continues only unstarted stages", async () => {
  const f = fixture();
  await executeWorkflow(f.w, f.host);
  expect(f.w.status).toBe("paused");
  expect(f.calls).toEqual([
    "build_part",
    "validate_model",
    "save_project_part",
  ]);
  expect(f.w.stages.map((s) => s.status)).toEqual(["verified", "unstarted"]);
  await executeWorkflow(f.w, f.host);
  expect(f.w.status).toBe("completed");
  expect(f.calls.filter((c) => c === "build_part")).toHaveLength(1);
  expect(f.calls.filter((c) => c === "modify_part")).toHaveLength(1);
});
it.each(["new", "existing"])(
  "advances the native revision between consecutive stages on a %s part",
  async (target) => {
    const f = fixture();
    f.w.spec.pauseBetweenStages = false;
    if (target === "existing") {
      f.w.binding.documentId = f.state.documentId;
      f.w.initialIdentity = {
        documentId: f.state.documentId,
        modelId: f.state.modelId,
        configuration: f.state.configuration,
        updateStamp: f.state.updateStamp,
      };
      f.w.spec.stages[0]!.operation = "modify_part";
      f.w.spec.stages[0]!.arguments = {
        steps: [
          {
            ...(
              f.w.spec.stages[1]!.arguments.steps as Record<string, unknown>[]
            )[0],
            name: "InitialHole",
          },
        ],
      };
      f.w.spec.stages[0]!.checks.volumeMm3.expected -= 50 * Math.PI;
    }
    f.w.sha256 = workflowHash(f.w);
    f.w.approvedSha256 = f.w.sha256;
    await executeWorkflow(f.w, f.host);
    expect(f.w.status).toBe("completed");
    expect(f.w.stages.every((s) => s.status === "verified")).toBe(true);
    expect(f.calls.filter((c) => c === "save_project_part")).toHaveLength(2);
  },
);
it.each(["revision", "configuration", "model"])(
  "rejects a changed %s even with the same volume before continuing",
  async (kind) => {
    const f = fixture();
    await executeWorkflow(f.w, f.host);
    if (kind === "revision") f.state.updateStamp++;
    if (kind === "configuration") f.state.configuration = "Other";
    if (kind === "model") f.state.modelId = "other";
    await executeWorkflow(f.w, f.host);
    expect(f.w.status).toBe("failed");
    expect(f.calls).not.toContain("modify_part");
  },
);
it.each(["validate_model", "save_project_part"] as const)(
  "keeps a successful write separate from failed %s and never replays it",
  async (operation) => {
    const f = fixture(),
      original = f.host.execute;
    f.host.execute = async (op) =>
      op === operation
        ? {
            ok: false,
            error: { code: "READ_OR_SAVE_FAILED", message: "fixture failure" },
          }
        : original(op);
    await executeWorkflow(f.w, f.host);
    expect(f.w.status).toBe("failed");
    expect(f.w.stages[0]?.write?.ok).toBe(true);
    expect(f.w.stages[0]?.status).toBe("failed");
    await expect(executeWorkflow(f.w, f.host)).rejects.toThrow(
      /never replayed/,
    );
    expect(f.calls.filter((c) => c === "build_part")).toHaveLength(1);
  },
);
it("retains failed geometry, blocks later stages and requires passing checks before saving", async () => {
  const f = fixture();
  f.state.solidBodies[0]!.volumeMm3 = 123;
  await executeWorkflow(f.w, f.host);
  expect(f.w.stages[0]?.checks?.some((c) => c.status === "failed")).toBe(true);
  expect(f.calls).toEqual(["build_part", "validate_model"]);
});
it("does not start a later stage when cancellation arrives after verification", async () => {
  const f = fixture();
  f.w.spec.pauseBetweenStages = false;
  f.w.sha256 = workflowHash(f.w);
  f.w.approvedSha256 = f.w.sha256;
  const original = f.host.execute;
  f.host.execute = async (op) => {
    const r = await original(op);
    if (op === "save_project_part") f.abort.abort();
    return r;
  };
  await executeWorkflow(f.w, f.host);
  expect(f.w.status).toBe("paused");
  expect(f.calls).not.toContain("modify_part");
});
it("binds new-part continuation to the returned document and carries revision/configuration to native writes", async () => {
  const f = fixture(),
    original = f.host.execute;
  const requests: unknown[] = [];
  const host = {
    ...f.host,
    execute: async (
      ...args: Parameters<Parameters<typeof executeWorkflow>[1]["execute"]>
    ) => {
      requests.push(args);
      return original(args[0]);
    },
  };
  await executeWorkflow(f.w, host);
  await executeWorkflow(f.w, host);
  expect(requests).toContainEqual([
    "modify_part",
    f.w.spec.stages[1]!.arguments,
    { sessionId: "solidworks:test", documentId: "owned" },
    {
      documentId: "owned",
      modelId: "model",
      configuration: "Default",
      updateStamp: 1,
    },
  ]);
});
it("rejects edited commands/checks/policy and invalid stage order before any dispatch", async () => {
  const f = fixture();
  f.w.spec.stages[0]!.checks.bodyCount = 2;
  await expect(executeWorkflow(f.w, f.host)).rejects.toThrow(/changed/);
  expect(f.calls).toEqual([]);
  const changed = structuredClone(stagedSpec);
  changed.stages.reverse();
  expect(workflowSchema.safeParse(changed).success).toBe(false);
  const oversized = structuredClone(stagedSpec);
  oversized.stages[0]!.arguments.steps = Array.from({ length: 13 }, (_, i) => ({
    action: "box",
    name: `Body${i}`,
    width: 1,
    height: 1,
    depth: 1,
  }));
  expect(workflowSchema.safeParse(oversized).success).toBe(false);
});
it("keeps an unknown native outcome terminal without verification, save or replay", async () => {
  const f = fixture();
  f.host.execute = async (op) => {
    f.calls.push(op);
    return {
      ok: false,
      error: { code: "OUTCOME_UNKNOWN", message: "Lost native connection" },
    };
  };
  await executeWorkflow(f.w, f.host);
  expect(f.calls).toEqual(["build_part"]);
  expect(f.w.stages[0]?.write?.error?.code).toBe("OUTCOME_UNKNOWN");
  await expect(executeWorkflow(f.w, f.host)).rejects.toThrow(/never replayed/);
});
it.each(["dirty", "wrong-volume", "native-invalid"])(
  "does not label a %s saved result as a verified milestone",
  async (kind) => {
    const f = fixture(),
      original = f.host.execute;
    f.host.execute = async (op) => {
      const result = await original(op);
      if (op === "save_project_part") {
        const data = result.data as typeof f.state;
        if (kind === "dirty") data.modified = true;
        if (kind === "wrong-volume") data.solidBodies[0]!.volumeMm3 = 30000;
        if (kind === "native-invalid") data.validation.passed = false;
      }
      return result;
    };
    await executeWorkflow(f.w, f.host);
    expect(f.w.status).toBe("failed");
    expect(f.w.stages[0]?.save?.ok).toBe(true);
    expect(f.w.stages[0]?.status).toBe("failed");
    expect(f.w.lastVerified).toBeUndefined();
    expect(f.calls).not.toContain("modify_part");
  },
);
