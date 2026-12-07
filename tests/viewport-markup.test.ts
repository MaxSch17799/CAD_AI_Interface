import { describe, it, expect } from "vitest";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createCanvas } from "@napi-rs/canvas";
import { Controller } from "../apps/desktop/main/controller";
import { ReferenceLibrary } from "../apps/desktop/main/references";
import {
  cleanMarkupPng,
  markupInputSchema,
} from "../apps/desktop/main/viewport-markup";
import { operationSchemas, discoverTools } from "../packages/core/src/tools";
import type {
  AgentRequest,
  CadSession,
  ViewportMarkupInput,
} from "../packages/shared-types/src";

const png = () => createCanvas(80, 60).toDataURL("image/png");
describe("model markup boundary", () => {
  it("retains immutable local views, sends actual images only on explicit consented send, rejects stale/foreign references", async () => {
    const root = mkdtempSync(join(tmpdir(), "cad-markup-")),
      requests: AgentRequest[] = [];
    let snapshotId = "mesh:" + "a".repeat(32),
      staleFace = false;
    const reference = "face:" + "b".repeat(32);
    const session: CadSession = {
      id: "solidworks:markup",
      program: "solidworks",
      label: "SOLIDWORKS",
      installed: true,
      running: true,
      ready: true,
      connected: true,
      capabilities: ["get_viewport", "inspect_reference"],
      documents: [{ id: "part", name: "Fixture" }],
      detail: "fixture",
    };
    const controller = new Controller(root, resolve("bridges"), {}, () => {}, {
      adapters: [
        {
          id: "solidworks",
          probe: async () => [session],
          execute: async (r) =>
            r.operation === "get_viewport"
              ? {
                  ok: true,
                  data: {
                    snapshotId,
                    updateStamp: 4,
                    configuration: "Default",
                    documentId: "part",
                  },
                }
              : staleFace
                ? {
                    ok: false,
                    error: { code: "STALE_SELECTION", message: "Face changed" },
                  }
                : {
                    ok: true,
                    data: {
                      snapshotId,
                      reference,
                      topology: "face",
                      label: "Top",
                      areaMm2: 100,
                      configuration: "Default",
                      updateStamp: 4,
                    },
                  },
        },
      ],
      provider: {
        id: "codex",
        probe: async () => ({
          id: "codex",
          name: "fixture",
          installed: true,
          connected: true,
          authenticated: true,
          models: [],
          capabilities: [],
          detail: "fixture",
        }),
        run: async (r) => {
          requests.push(r);
        },
        cancel: async () => {},
        dispose: async () => {},
      },
    });
    try {
      await controller.diagnose();
      controller.bind({ sessionId: session.id, documentId: "part" });
      const projectId = controller.snapshot().activeProjectId;
      const input: ViewportMarkupInput = {
        snapshotId,
        reference,
        pngDataUrl: png(),
        note: "Add a dimensioned hole here",
        camera: {
          position: [20, 20, 20],
          target: [0, 0, 0],
          up: [0, 0, 1],
          fov: 35,
        },
      };
      const asset = await controller.saveViewportMarkup(input);
      expect(requests).toHaveLength(0);
      expect(asset.markupSource?.selection?.areaMm2).toBe(100);
      const library = new ReferenceLibrary(root, projectId);
      expect(library.resolve(asset.id).asset.sha256).toBe(asset.sha256);
      await expect(
        controller.send("Use this marked face", [asset.id]),
      ).rejects.toThrow(/cloud/i);
      await controller.setCloudAllowed(true);
      await controller.send("Use this marked face", [asset.id]);
      expect(requests).toHaveLength(1);
      expect(requests[0]!.images?.[0]?.imageUrl).toMatch(
        /^data:image\/png;base64,/,
      );
      expect(
        JSON.parse(requests[0]!.context).attachedModelViews[0].selection
          .reference,
      ).toBe(reference);
      expect(requests[0]!.context).not.toContain("base64");
      const history = controller
        .snapshot()
        .projects.find((p) => p.id === projectId)!;
      expect(
        history.messages.find((m) => m.role === "user")?.attachments?.[0]
          ?.assetId,
      ).toBe(asset.id);
      expect(JSON.stringify(history)).not.toContain("base64");
      expect(
        readFileSync(join(root, "operations.jsonl"), "utf8"),
      ).not.toContain("base64");
      staleFace = true;
      await expect(
        controller.send("Use this stale face", [asset.id]),
      ).rejects.toThrow(/Face changed/);
      staleFace = false;
      snapshotId = "mesh:" + "c".repeat(32);
      await expect(controller.send("Use old view", [asset.id])).rejects.toThrow(
        /changed model/,
      );
      await expect(
        controller.saveViewportMarkup({
          ...input,
          reference: "face:" + "f".repeat(32),
        }),
      ).rejects.toThrow();
      controller.createProject("Other project");
      await controller.setCloudAllowed(true);
      await expect(
        controller.send("Foreign attachment", [asset.id]),
      ).rejects.toThrow();
      expect(requests).toHaveLength(1);
    } finally {
      await controller.dispose();
      rmSync(root, { recursive: true, force: true });
    }
  });
  it("bounds decoded images and strictly validates camera/ray transport", async () => {
    expect(await cleanMarkupPng(png())).toBeInstanceOf(Buffer);
    await expect(
      cleanMarkupPng(createCanvas(2401, 2).toDataURL("image/png")),
    ).rejects.toThrow(/2400/);
    expect(() =>
      markupInputSchema.parse({
        snapshotId: "mesh:" + "a".repeat(32),
        pngDataUrl: png(),
        note: "",
        camera: {
          position: [0, 0, 1],
          target: [0, 0, 0],
          up: [0, 1, 0],
          fov: NaN,
        },
      }),
    ).toThrow();
    const ray = {
      snapshotId: "mesh:" + "a".repeat(32),
      origin: [0, 0, 50],
      direction: [0, 0, -1],
    };
    expect(operationSchemas.pick_face.parse(ray)).toEqual(ray);
    expect(() =>
      operationSchemas.pick_face.parse({ ...ray, direction: [0, 0, 0] }),
    ).toThrow();
    expect(() =>
      operationSchemas.pick_face.parse({ ...ray, origin: [Infinity, 0, 0] }),
    ).toThrow();
    expect(
      discoverTools(["pick_face", "get_viewport", "inspect_reference"]).map(
        (t) => t.name,
      ),
    ).toEqual(["inspect_reference"]);
  });
});
