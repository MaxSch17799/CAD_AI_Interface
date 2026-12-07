import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, it, vi } from "vitest";
import { Controller } from "../apps/desktop/main/controller";
import type {
  AiProvider,
  CadAdapter,
  CadSession,
  ToolResult,
} from "../packages/shared-types/src";
it("coalesces connection checks and returns an idle snapshot without admitting concurrent CAD work", async () => {
  const directory = mkdtempSync(join(tmpdir(), "cad-diag-lock-"));
  let release!: (s: CadSession[]) => void;
  const probe = vi.fn(
    () =>
      new Promise<CadSession[]>((resolve) => {
        release = resolve;
      }),
  );
  const provider: AiProvider = {
    id: "codex",
    probe: async () => ({
      id: "codex",
      name: "fixture",
      installed: false,
      connected: false,
      authenticated: false,
      models: [],
      capabilities: [],
      detail: "fixture",
    }),
    run: vi.fn(),
    cancel: vi.fn(),
    dispose: async () => {},
  };
  const c = new Controller(directory, resolve("bridges"), {}, () => {}, {
    provider,
    adapters: [{ id: "solidworks", probe, execute: vi.fn() }],
  });
  try {
    const first = c.diagnose(),
      second = c.diagnose();
    expect(c.snapshot().task?.kind).toBe("workspace");
    expect(c.snapshot().busy).toBe(true);
    await expect(c.runTool("get_model_state", {})).rejects.toThrow(
      /already running/,
    );
    release([]);
    expect((await first).busy).toBe(false);
    expect((await second).busy).toBe(false);
    expect(probe).toHaveBeenCalledTimes(1);
    expect(provider.run).not.toHaveBeenCalled();
  } finally {
    release?.([]);
    await c.dispose();
    rmSync(directory, { recursive: true, force: true });
  }
});

it("keeps local inspection and cancellation independent of AI generation", async () => {
  const directory = mkdtempSync(join(tmpdir(), "cad-local-activity-"));
  const session: CadSession = {
    id: "solidworks:fixture",
    program: "solidworks",
    label: "SOLIDWORKS",
    installed: true,
    running: true,
    connected: true,
    ready: true,
    capabilities: ["inspect_geometry"],
    documents: [{ id: "part", name: "Fixture" }],
    detail: "mock",
  };
  let release!: (value: ToolResult) => void;
  const adapter: CadAdapter = {
    id: "solidworks",
    probe: async () => [session],
    execute: () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  };
  const provider: AiProvider = {
    id: "codex",
    probe: async () => ({
      id: "codex",
      name: "fixture",
      installed: false,
      connected: false,
      authenticated: false,
      models: [],
      capabilities: [],
      detail: "No AI needed",
    }),
    run: vi.fn(),
    cancel: vi.fn(),
    dispose: async () => {},
  };
  const controller = new Controller(
    directory,
    resolve("bridges"),
    {},
    () => {},
    { provider, adapters: [adapter] },
  );
  try {
    await controller.diagnose();
    controller.bind({ sessionId: session.id, documentId: "part" });
    const read = controller.runTool("inspect_geometry", { kind: "dimensions" });
    const snapshot = controller.snapshot();
    expect(snapshot.task).toMatchObject({
      kind: "cad",
      operation: "inspect_geometry",
      label: "Inspecting CAD",
    });
    expect(snapshot.events.at(-1)).toMatchObject({
      type: "progress",
      taskId: snapshot.task!.id,
    });
    await controller.cancel();
    expect(provider.run).not.toHaveBeenCalled();
    expect(provider.cancel).not.toHaveBeenCalled();
    release({ ok: true, data: { dimensions: [] } });
    expect((await read).ok).toBe(true);
    expect(controller.snapshot().busy).toBe(false);
    expect(controller.snapshot().task).toBeUndefined();
    expect(
      controller.snapshot().projects[0]?.operations[0]?.durationMs,
    ).toBeGreaterThanOrEqual(0);
  } finally {
    release?.({
      ok: false,
      error: { code: "CANCELLED", message: "Test cleanup" },
    });
    await controller.dispose();
    rmSync(directory, { recursive: true, force: true });
  }
});
