import { describe, it, expect } from "vitest";
import { validateViewport } from "../packages/core/src/viewport";
import { operationSchemas, discoverTools } from "../packages/core/src/tools";
import { ToolBroker } from "../packages/core/src/broker";
import { Controller } from "../apps/desktop/main/controller";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type {
  CadAdapter,
  CadSession,
  OperationRecord,
} from "../packages/shared-types/src";
const fixture = () => ({
  snapshotId: "mesh:test",
  documentId: "part",
  units: "mm",
  updateStamp: 1,
  readAt: new Date().toISOString(),
  bounds: { min: [0, 0, 0], max: [10, 10, 0] },
  triangleCount: 1,
  source: "test",
  warnings: [],
  faces: [
    {
      id: "face:test",
      bodyId: "b",
      label: "Face",
      kind: "planar",
      areaMm2: 50,
      positions: [0, 0, 0, 10, 0, 0, 0, 10, 0],
    },
  ],
  edges: [],
  bodies: [{ id: "b", label: "Body", faceIds: ["face:test"], edgeIds: [] }],
});
describe("native view data boundary", () => {
  it("passes only the current verified pick to the agent and clears it on explicit deselection", async () => {
    const directory = mkdtempSync(join(tmpdir(), "cad-selected-context-")),
      contexts: any[] = [];
    const session: CadSession = {
      id: "solidworks:pick",
      program: "solidworks",
      label: "SOLIDWORKS",
      installed: true,
      running: true,
      ready: true,
      connected: true,
      capabilities: ["inspect_reference", "get_viewport"],
      documents: [{ id: "p", name: "Part" }],
      detail: "mock",
    };
    const selected = {
      reference: "face:" + "b".repeat(32),
      topology: "face",
      updateStamp: 4,
      snapshotId: "mesh:old",
      areaMm2: 100,
    };
    let selectionAvailable = true;
    const adapter: CadAdapter = {
      id: "solidworks",
      probe: async () => [session],
      execute: async (request) =>
        request.operation === "get_viewport"
          ? { ok: true, data: { snapshotId: "mesh:new", updateStamp: 4 } }
          : selectionAvailable
            ? { ok: true, data: selected }
            : {
                ok: false,
                error: { code: "STALE_SELECTION", message: "Geometry changed" },
              },
    };
    const controller = new Controller(
      directory,
      resolve("bridges"),
      {},
      () => {},
      {
        adapters: [adapter],
        provider: {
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
          run: async (request) => {
            contexts.push(JSON.parse(request.context));
          },
          cancel: async () => {},
          dispose: async () => {},
        },
      },
    );
    try {
      await controller.diagnose();
      controller.bind({ sessionId: session.id, documentId: "p" });
      await controller.setCloudAllowed(true);
      await controller.runTool("inspect_reference", {
        reference: selected.reference,
      });
      await controller.send("Inspect the selected face");
      expect(contexts[0].selectedGeometry).toEqual(selected);
      controller.clearGeometrySelection();
      await controller.send("No face selected now");
      expect(contexts[1].selectedGeometry).toBeUndefined();
      await controller.runTool("inspect_reference", {
        reference: selected.reference,
      });
      selectionAvailable = false;
      await controller.runTool("inspect_reference", {
        reference: selected.reference,
      });
      await controller.send("The last pick was stale");
      expect(contexts[2].selectedGeometry).toBeUndefined();
      selectionAvailable = true;
      await controller.runTool("inspect_reference", {
        reference: selected.reference,
      });
      await controller.runTool("get_viewport", {});
      await controller.send(
        "A new snapshot replaced the pick without changing its stamp",
      );
      expect(contexts[3].selectedGeometry).toBeUndefined();
    } finally {
      await controller.dispose();
      rmSync(directory, { recursive: true, force: true });
    }
  });
  it("rejects malformed, oversized and misbound topology buffers", () => {
    expect(validateViewport(fixture()).triangleCount).toBe(1);
    for (const transform of [
      (s: any) => s.faces[0].positions.push(1),
      (s: any) => (s.faces[0].positions[0] = NaN),
      (s: any) => (s.triangleCount = 2),
      (s: any) => (s.bodies[0].faceIds = ["missing"]),
      (s: any) => (s.faces[0].normals = [1, 0, 0]),
      (s: any) => (s.faces = Array.from({ length: 2001 }, () => s.faces[0])),
    ]) {
      const data = fixture();
      transform(data);
      expect(() => validateViewport(data)).toThrow();
    }
  });
  it("keeps mesh buffers out of persisted/cloud operation results and agent tools", async () => {
    const scene = fixture(),
      logs: OperationRecord[] = [];
    const session: CadSession = {
      id: "solidworks:test",
      program: "solidworks",
      label: "test",
      installed: true,
      running: true,
      connected: true,
      ready: true,
      capabilities: ["get_viewport", "pick_face"],
      documents: [{ id: "part", name: "test" }],
      detail: "mock",
    };
    const adapter: CadAdapter = {
      id: "solidworks",
      probe: async () => [session],
      execute: async (request) => ({
        ok: true,
        data:
          request.operation === "pick_face"
            ? { snapshotId: scene.snapshotId, face: scene.faces[0] }
            : scene,
      }),
    };
    const broker = new ToolBroker({
      adapters: [adapter],
      getSessions: () => [session],
      approve: async () => false,
      log: (r) => logs.push(r),
    });
    const result = await broker.execute(
      "get_viewport",
      {},
      { sessionId: session.id, documentId: "part" },
      "t",
      "ask",
      new AbortController().signal,
    );
    expect((result.data as any).faces).toHaveLength(1);
    expect(logs[0]!.result.data).not.toHaveProperty("faces");
    expect(discoverTools(["get_viewport"])).toEqual([]);
    await broker.execute(
      "pick_face",
      {
        snapshotId: "mesh:" + "a".repeat(32),
        origin: [0, 0, 50],
        direction: [0, 0, -1],
      },
      { sessionId: session.id, documentId: "part" },
      "pick",
      "ask",
      new AbortController().signal,
    );
    expect((logs[1]!.result.data as any).face).toEqual({
      id: scene.faces[0]!.id,
    });
    expect(JSON.stringify(logs[1])).not.toContain("positions");
  });
  it("requires an exact opaque face token and bounded circle/rectangle parameters", () => {
    const args = {
      reference: "face:" + "a".repeat(32),
      name: "FaceCut",
      mode: "cut",
      depth: 2,
      profile: { kind: "circle", center: [0, 0], diameter: 4 },
    };
    expect(operationSchemas.sketch_face.safeParse(args).success).toBe(true);
    for (const changes of [
      { reference: "Face1" },
      { depth: Infinity },
      { profile: { kind: "circle", center: [0, 0], diameter: true } },
      { profile: { kind: "rectangle", corner1: [0, 0], corner2: [0, 10] } },
      { code: "unsafe" },
    ])
      expect(
        operationSchemas.sketch_face.safeParse({ ...args, ...changes }).success,
      ).toBe(false);
  });
});
