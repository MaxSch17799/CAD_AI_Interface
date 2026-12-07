import { it, expect } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Controller } from "../apps/desktop/main/controller";
import { ProjectStore } from "../packages/storage/src";
import type {
  AiProvider,
  CadAdapter,
  CadSession,
  ToolRequest,
} from "../packages/shared-types/src";
const spec = {
  summary: "Two-stage synthetic plate",
  pauseBetweenStages: true,
  stages: [
    {
      title: "Base",
      operation: "build_part",
      arguments: {
        name: "StagedPlate",
        steps: [
          { action: "box", name: "Base", width: 10, height: 10, depth: 10 },
        ],
      },
      checks: { bodyCount: 1, volumeMm3: { expected: 1000, tolerance: 0.01 } },
    },
    {
      title: "Hole",
      operation: "modify_part",
      arguments: {
        steps: [
          {
            action: "hole",
            name: "Hole",
            diameter: 2,
            face: "+z",
            center: [5, 5, 10],
            depth: 2,
          },
        ],
      },
      checks: {
        bodyCount: 1,
        volumeMm3: { expected: 1000 - 2 * Math.PI, tolerance: 0.01 },
      },
    },
  ],
};
function fixture(thirdStage = false) {
  const workflowSpec = structuredClone(spec);
  if (thirdStage)
    workflowSpec.stages.push({
      ...structuredClone(spec.stages[1]!),
      title: "Second hole",
      arguments: {
        steps: [
          {
            action: "hole",
            name: "Hole2",
            diameter: 2,
            face: "+z",
            center: [8, 8, 10],
            depth: 2,
          },
        ],
      },
      checks: {
        bodyCount: 1,
        volumeMm3: { expected: 1000 - 4 * Math.PI, tolerance: 0.01 },
      },
    });
  const directory = mkdtempSync(join(tmpdir(), "staged-controller-")),
    calls: ToolRequest[] = [];
  const session: CadSession = {
    id: "solidworks:fixture",
    program: "solidworks",
    label: "Fixture",
    installed: true,
    connected: true,
    running: true,
    ready: true,
    capabilities: [
      "build_part",
      "modify_part",
      "get_model_state",
      "validate_model",
      "save_project_part",
    ],
    documents: [],
    detail: "mock",
  };
  let stamp = 1,
    volume = 1000,
    turns = 0;
  const adapter: CadAdapter = {
    id: "solidworks",
    probe: async () => [session],
    execute: async (r) => {
      calls.push(r);
      if (r.operation === "modify_part") {
        stamp++;
        volume -= 2 * Math.PI;
      }
      return {
        ok: true,
        data: {
          documentId: "fixture-part",
          modelId: "fixture-model",
          projectId: r.projectId,
          writable: true,
          documentName: "Fixture",
          configuration: "Default",
          updateStamp: stamp,
          modified: false,
          validation: { passed: true },
          solidBodies: [{ volumeMm3: volume }],
        },
      };
    },
  };
  const provider: AiProvider = {
    id: "codex",
    probe: async () => ({
      id: "codex",
      name: "Mock",
      installed: true,
      connected: true,
      authenticated: true,
      models: [],
      capabilities: [],
      detail: "mock",
    }),
    run: async (request, _event, tool) => {
      turns++;
      expect(request.tools.some((t) => t.name === "propose_cad_workflow")).toBe(
        true,
      );
      expect(
        (await tool("propose_cad_workflow", structuredClone(workflowSpec))).ok,
      ).toBe(true);
    },
    cancel: async () => {},
    dispose: async () => {},
  };
  let controller = new Controller(directory, resolve("bridges"), {}, () => {}, {
    provider,
    adapters: [adapter],
  });
  return {
    get controller() {
      return controller;
    },
    calls,
    directory,
    session,
    get turns() {
      return turns;
    },
    async setup() {
      await controller.diagnose();
      controller.bind({ sessionId: session.id, documentId: "__new__" });
      await controller.setCloudAllowed(true);
      await controller.send("Make a staged plate");
    },
    async restart(alreadyDisposed = false) {
      if (!alreadyDisposed) await controller.dispose();
      controller = new Controller(directory, resolve("bridges"), {}, () => {}, {
        provider,
        adapters: [adapter],
      });
      await controller.diagnose();
    },
    async close() {
      await controller.dispose();
      rmSync(directory, { recursive: true, force: true });
    },
  };
}
it("stores a complete review without writes, consumes approval/Continue once and makes no additional AI turn", async () => {
  const f = fixture();
  try {
    await f.setup();
    const w = f.controller.snapshot().projects[0]!.cadWorkflows![0]!;
    expect(f.calls).toEqual([]);
    const approvals = await Promise.allSettled([
      f.controller.reviewWorkflow(w.id, "approve"),
      f.controller.reviewWorkflow(w.id, "approve"),
    ]);
    expect(approvals.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(w.status).toBe("paused");
    const continuations = await Promise.allSettled([
      f.controller.reviewWorkflow(w.id, "continue", undefined, 1),
      f.controller.reviewWorkflow(w.id, "continue", undefined, 1),
    ]);
    expect(continuations.filter((r) => r.status === "fulfilled")).toHaveLength(
      1,
    );
    expect(w.status).toBe("completed");
    expect(f.turns).toBe(1);
    expect(f.calls.filter((r) => r.operation === "build_part")).toHaveLength(1);
    expect(f.calls.find((r) => r.operation === "modify_part")).toMatchObject({
      binding: { sessionId: f.session.id, documentId: "fixture-part" },
      expectedUpdateStamp: 1,
      expectedConfiguration: "Default",
    });
  } finally {
    await f.close();
  }
});
it("persists a saved pause across restart and never silently migrates approval to a new session", async () => {
  const f = fixture();
  try {
    await f.setup();
    const id = f.controller.snapshot().projects[0]!.cadWorkflows![0]!.id;
    await f.controller.reviewWorkflow(id, "approve");
    f.session.id = "solidworks:restarted";
    await f.restart();
    expect(f.controller.snapshot().projects[0]!.cadWorkflows![0]!.status).toBe(
      "paused",
    );
    await expect(
      f.controller.reviewWorkflow(id, "continue", undefined, 1),
    ).rejects.toThrow(/target changed|unavailable/);
    expect(f.calls.filter((r) => r.operation === "modify_part")).toHaveLength(
      0,
    );
  } finally {
    await f.close();
  }
});
it("marks a persisted running stage interrupted without dispatching any recovery write", async () => {
  const f = fixture();
  try {
    await f.setup();
    await f.controller.dispose();
    const store = new ProjectStore(f.directory),
      p = store.list()[0]!,
      w = p.cadWorkflows![0]!;
    w.status = "running";
    w.stages[0]!.status = "running";
    store.save(p);
    store.close();
    await f.restart(true);
    const restored = f.controller.snapshot().projects[0]!.cadWorkflows![0]!;
    expect(restored.status).toBe("interrupted");
    expect(restored.stages[0]!.status).toBe("interrupted");
    await expect(
      f.controller.reviewWorkflow(restored.id, "continue"),
    ).rejects.toThrow(/no longer/);
    expect(f.calls).toEqual([]);
  } finally {
    await f.close();
  }
});

it("rejects delayed duplicate Continue rather than advancing another saved stage", async () => {
  const f = fixture(true);
  try {
    await f.setup();
    const w = f.controller.snapshot().projects[0]!.cadWorkflows![0]!;
    await f.controller.reviewWorkflow(w.id, "approve");
    await f.controller.reviewWorkflow(w.id, "continue", undefined, 1);
    expect(w.status).toBe("paused");
    await expect(
      f.controller.reviewWorkflow(w.id, "continue", undefined, 1),
    ).rejects.toThrow(/earlier milestone/);
    expect(f.calls.filter((r) => r.operation === "modify_part")).toHaveLength(
      1,
    );
    await f.controller.reviewWorkflow(w.id, "continue", undefined, 2);
    expect(w.status).toBe("completed");
  } finally {
    await f.close();
  }
});
