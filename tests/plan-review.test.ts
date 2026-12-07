import { describe, it, expect } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Controller } from "../apps/desktop/main/controller";
import type {
  AiProvider,
  CadAdapter,
  CadSession,
  ToolRequest,
} from "../packages/shared-types/src";
function fixture() {
  const directory = mkdtempSync(join(tmpdir(), "cad-plan-review-")),
    calls: ToolRequest[] = [];
  const session: CadSession = {
    id: "solidworks:test",
    program: "solidworks",
    label: "SOLIDWORKS",
    installed: true,
    running: true,
    connected: true,
    ready: true,
    capabilities: ["build_part", "modify_part", "get_model_state"],
    documents: [],
    detail: "mock",
  };
  const adapter: CadAdapter = {
    id: "solidworks",
    probe: async () => [session],
    execute: async (request) => {
      calls.push(request);
      return {
        ok: true,
        data: {
          documentId: "part-created",
          documentName: "Reviewed block",
          writable: true,
          projectId: request.projectId,
        },
      };
    },
  };
  let turns = 0;
  const provider: AiProvider = {
    id: "fake",
    probe: async () => ({
      id: "codex",
      name: "test",
      installed: true,
      connected: true,
      authenticated: true,
      models: [],
      capabilities: [],
      detail: "mock",
    }),
    run: async (request, _events, tool) => {
      turns++;
      expect(request.tools.some((t) => t.name === "propose_cad_plan")).toBe(
        true,
      );
      await tool("propose_cad_plan", {
        summary: turns === 1 ? "Create a 20 mm block" : "Create a 30 mm block",
        operation: "build_part",
        arguments: {
          name: "Reviewed block",
          steps: [
            {
              action: "box",
              name: "Body",
              width: turns === 1 ? 20 : 30,
              height: 20,
              depth: 20,
            },
          ],
        },
      });
    },
    cancel: async () => {},
    dispose: async () => {},
  };
  const controller = new Controller(
    directory,
    resolve("bridges"),
    {},
    () => {},
    { provider, adapters: [adapter] },
  );
  return {
    controller,
    session,
    adapter,
    calls,
    get turns() {
      return turns;
    },
    async setup() {
      await controller.diagnose();
      controller.bind({ sessionId: session.id, documentId: "__new__" });
      await controller.setCloudAllowed(true);
    },
    async close() {
      await controller.dispose();
      rmSync(directory, { recursive: true, force: true });
    },
  };
}
describe("concrete CAD plan review", () => {
  it("reconnects an approved, unstarted new-part intent without another model turn", async () => {
    const f = fixture();
    try {
      await f.setup();
      await f.controller.send("Make a block");
      const plan = f.controller.snapshot().projects[0]!.cadPlans![0]!,
        args = structuredClone(plan.arguments);
      f.session.ready = false;
      f.session.connected = false;
      f.adapter.probe = async () => [
        {
          ...f.session,
          id: "solidworks:restarted",
          ready: true,
          connected: true,
        },
      ];
      await f.controller.reviewPlan(plan.id, "approve");
      expect(f.calls).toHaveLength(1);
      expect(f.calls[0]!.binding.sessionId).toBe("solidworks:restarted");
      expect(f.calls[0]!.arguments).toEqual(args);
      expect(f.turns).toBe(1);
      expect(plan.status).toBe("completed");
    } finally {
      await f.close();
    }
  });
  it("stores the proposal without native writes and executes its exact arguments once without another model turn", async () => {
    const f = fixture();
    try {
      await f.setup();
      await f.controller.send("Make a block");
      const plan = f.controller.snapshot().projects[0]!.cadPlans![0]!;
      expect(plan.status).toBe("pending");
      expect(f.calls).toHaveLength(0);
      const results = await Promise.allSettled([
        f.controller.reviewPlan(plan.id, "approve"),
        f.controller.reviewPlan(plan.id, "approve"),
      ]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(f.calls).toHaveLength(1);
      expect(f.calls[0]!.arguments).toEqual(plan.arguments);
      expect(f.turns).toBe(1);
      expect(plan.status).toBe("completed");
    } finally {
      await f.close();
    }
  });
  it("revokes an old plan before requesting changes and declines without writes", async () => {
    const f = fixture();
    try {
      await f.setup();
      await f.controller.send("Make a block");
      const old = f.controller.snapshot().projects[0]!.cadPlans![0]!;
      await f.controller.reviewPlan(old.id, "changes", "Make it 30 mm long");
      expect(old.status).toBe("changes_requested");
      expect(f.calls).toHaveLength(0);
      await expect(
        f.controller.reviewPlan(old.id, "approve"),
      ).rejects.toThrow();
      const revised = f.controller.snapshot().projects[0]!.cadPlans!.at(-1)!;
      expect(revised.id).not.toBe(old.id);
      expect(revised.arguments.steps).toEqual([
        { action: "box", name: "Body", width: 30, height: 20, depth: 20 },
      ]);
      await f.controller.reviewPlan(revised.id, "decline");
      expect(f.calls).toHaveLength(0);
      expect(revised.status).toBe("declined");
    } finally {
      await f.close();
    }
  });
  it("also routes a typed approval to the existing concrete plan", async () => {
    const f = fixture();
    try {
      await f.setup();
      await f.controller.send("Make a block");
      await f.controller.send("I approve");
      expect(f.calls).toHaveLength(1);
      expect(f.turns).toBe(1);
    } finally {
      await f.close();
    }
  });
});
