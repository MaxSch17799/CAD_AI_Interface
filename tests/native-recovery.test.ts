import { it, expect, vi } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { Controller } from "../apps/desktop/main/controller";
import { ProjectStore } from "../packages/storage/src";
import type {
  AiProvider,
  CadAdapter,
  CadSession,
} from "../packages/shared-types/src";
it("reconnects a verified owned model across sessions without following titles or running a write", async () => {
  const directory = mkdtempSync(join(tmpdir(), "owned-reconnect-")),
    store = new ProjectStore(directory),
    id = randomUUID(),
    now = new Date().toISOString();
  store.save({
    id,
    name: "Owned",
    createdAt: now,
    updatedAt: now,
    messages: [],
    requirements: [],
    decisions: [],
    operations: [],
    cloudAllowed: false,
    preferredCad: "solidworks",
    targetModelId: "owned-model",
    binding: { sessionId: "solidworks:old", documentId: "old-doc" },
  });
  store.close();
  const adapter: CadAdapter = {
    id: "solidworks",
    probe: async () => [
      {
        id: "solidworks:new",
        program: "solidworks",
        label: "fixture",
        installed: true,
        running: true,
        ready: true,
        connected: true,
        capabilities: [],
        documents: [
          {
            id: "wrong",
            name: "Same title",
            modelId: "other-model",
            writable: true,
            projectId: id,
          },
          {
            id: "right",
            name: "Different title",
            modelId: "owned-model",
            writable: true,
            projectId: id,
          },
        ],
        detail: "fixture",
      },
    ],
    execute: vi.fn(),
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
      detail: "fixture",
    }),
    run: vi.fn(),
    cancel: async () => {},
    dispose: async () => {},
  };
  const c = new Controller(directory, resolve("bridges"), {}, () => {}, {
    provider,
    adapters: [adapter],
  });
  try {
    await c.diagnose();
    expect(c.snapshot().projects[0]!.binding).toEqual({
      sessionId: "solidworks:new",
      documentId: "right",
    });
    expect(adapter.execute).not.toHaveBeenCalled();
    expect(provider.run).not.toHaveBeenCalled();
  } finally {
    await c.dispose();
  }
});
it("persists a dispatch before native writes and retains unknown-outcome locking after restart", async () => {
  const directory = mkdtempSync(join(tmpdir(), "native-journal-"));
  let projectId = "",
    observed = false;
  const session: CadSession = {
    id: "solidworks:fixture",
    program: "solidworks",
    label: "fixture",
    installed: true,
    running: true,
    ready: true,
    connected: true,
    capabilities: ["modify_part", "get_model_state"],
    documents: [],
    detail: "fixture",
  };
  const provider: AiProvider = {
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
    run: vi.fn(),
    cancel: async () => {},
    dispose: async () => {},
  };
  const adapter: CadAdapter = {
    id: "solidworks",
    probe: async () => [{ ...session, ready: true, connected: true }],
    execute: vi.fn(async (request) => {
      if (request.operation === "get_model_state")
        return {
          ok: true,
          data: {
            documentId: "part",
            modelId: "model",
            writable: true,
            projectId,
          },
        };
      const store = new ProjectStore(directory);
      const receipt = store.list()[0]!.nativeDispatches!.at(-1)!;
      observed =
        receipt.state === "dispatched" && receipt.argumentsSha256.length === 64;
      store.close();
      return {
        ok: false,
        error: {
          code: "OUTCOME_UNKNOWN",
          message: "Synthetic lost native outcome",
        },
      };
    }),
  };
  const make = () =>
    new Controller(
      directory,
      resolve("bridges"),
      { mode: "automatic" },
      () => {},
      { provider, adapters: [adapter] },
    );
  let c = make();
  try {
    projectId = c.snapshot().projects[0]!.id;
    session.documents = [
      {
        id: "part",
        name: "Fixture",
        modelId: "model",
        writable: true,
        projectId,
      },
    ];
    await c.diagnose();
    c.bind({ sessionId: session.id, documentId: "part" });
    const args = {
      steps: [{ action: "dimension", dimension: "D1@Sketch", value: 12 }],
    };
    expect((await c.runTool("modify_part", args)).error?.code).toBe(
      "OUTCOME_UNKNOWN",
    );
    expect(observed).toBe(true);
    expect(c.snapshot().projects[0]!.recoveryRequired).toBeTruthy();
    await c.dispose();
    c = make();
    await c.diagnose();
    expect((await c.runTool("modify_part", args)).error?.code).toBe(
      "RECOVERY_REQUIRED",
    );
    await expect(c.acknowledgeRecovery()).rejects.toThrow(/inspect/);
    await expect(c.acknowledgeRecovery("abandon-new")).rejects.toThrow(
      /Only an interrupted new-part/,
    );
    await c.runTool("get_model_state", {});
    await c.acknowledgeRecovery();
    expect(c.snapshot().projects[0]!.recoveryRequired).toBeUndefined();
    expect(c.snapshot().projects[0]!.decisions.at(-1)).toMatch(/not replayed/);
    expect(
      vi
        .mocked(adapter.execute)
        .mock.calls.filter(([r]) => r.operation === "modify_part"),
    ).toHaveLength(1);
  } finally {
    await c.dispose();
  }
});
it("treats a persisted in-flight dispatch as unknown instead of replaying it", async () => {
  const directory = mkdtempSync(join(tmpdir(), "native-crash-")),
    store = new ProjectStore(directory),
    id = randomUUID(),
    now = new Date().toISOString();
  store.save({
    id,
    name: "Interrupted",
    createdAt: now,
    updatedAt: now,
    messages: [],
    requirements: [],
    decisions: [],
    operations: [],
    cloudAllowed: false,
    nativeDispatches: [
      {
        id: randomUUID(),
        taskId: "task",
        operation: "build_part",
        binding: { sessionId: "solidworks:old", documentId: "__new__" },
        startedAt: now,
        argumentsSha256: "a".repeat(64),
        state: "dispatched",
      },
    ],
  });
  store.close();
  const c = new Controller(directory, resolve("bridges"), {}, () => {}, {
    adapters: [],
  });
  try {
    expect(c.snapshot().projects[0]!.nativeDispatches![0]!.state).toBe(
      "unknown",
    );
    expect(c.snapshot().projects[0]!.recoveryRequired?.message).toMatch(
      /no operation was replayed/,
    );
  } finally {
    await c.dispose();
  }
});
it.each([false, true])(
  "abandons only a reviewed new-part intent and preserves other unresolved receipts (%s)",
  async (otherUnknown) => {
    const directory = mkdtempSync(join(tmpdir(), "native-abandon-")),
      store = new ProjectStore(directory),
      id = randomUUID(),
      now = new Date().toISOString(),
      dispatchId = randomUUID();
    store.save({
      id,
      name: "Interrupted new part",
      createdAt: now,
      updatedAt: now,
      messages: [],
      requirements: [],
      decisions: [],
      operations: [],
      cloudAllowed: false,
      threadId: "old-thread",
      targetModelId: "partial",
      binding: { sessionId: "solidworks:old", documentId: "__new__" },
      nativeDispatches: [
        {
          id: dispatchId,
          taskId: "task",
          operation: "build_part",
          binding: { sessionId: "solidworks:old", documentId: "__new__" },
          startedAt: now,
          argumentsSha256: "a".repeat(64),
          state: "dispatched",
        },
        ...(otherUnknown
          ? [
              {
                id: randomUUID(),
                taskId: "other-task",
                operation: "modify_part" as const,
                binding: {
                  sessionId: "solidworks:old",
                  documentId: "existing-part",
                },
                startedAt: now,
                argumentsSha256: "b".repeat(64),
                state: "unknown" as const,
              },
            ]
          : []),
      ],
      cadPlans: [
        {
          id: randomUUID(),
          summary: "Old",
          operation: "build_part",
          arguments: {},
          binding: { sessionId: "solidworks:old", documentId: "__new__" },
          createdAt: now,
          status: "pending",
        },
      ],
      questions: [
        {
          id: randomUUID(),
          question: "Continue old work?",
          options: ["Yes", "No"],
          allowOther: false,
          createdAt: now,
          status: "pending",
        },
      ],
    });
    store.close();
    const adapter: CadAdapter = {
      id: "solidworks",
      probe: vi.fn(async () => [
        {
          id: "solidworks:fresh",
          program: "solidworks" as const,
          label: "fixture",
          installed: true,
          running: true,
          ready: true,
          connected: true,
          capabilities: [],
          documents: [],
          detail: "fixture",
        },
      ]),
      execute: vi.fn(),
    };
    const c = new Controller(directory, resolve("bridges"), {}, () => {}, {
      adapters: [adapter],
    });
    try {
      await c.acknowledgeRecovery("abandon-new");
      const p = c.snapshot().projects[0]!;
      expect(p.binding).toEqual({
        sessionId: "solidworks:fresh",
        documentId: "__new__",
      });
      expect(p.targetModelId).toBeUndefined();
      expect(p.threadId).toBeUndefined();
      if (otherUnknown) {
        expect(p.recoveryRequired?.dispatchId).toBe(p.nativeDispatches![1]!.id);
        await expect(c.acknowledgeRecovery("abandon-new")).rejects.toThrow(
          /Only an interrupted new-part/,
        );
      } else expect(p.recoveryRequired).toBeUndefined();
      expect(p.nativeDispatches![0]).toMatchObject({
        state: "unknown",
        resolution: "abandoned-new",
      });
      expect(p.nativeDispatches![0]!.reviewedAt).toBeTruthy();
      expect(p.cadPlans![0]!.status).toBe("declined");
      expect(p.questions![0]!.status).toBe("cancelled");
      expect(adapter.execute).not.toHaveBeenCalled();
    } finally {
      await c.dispose();
    }
  },
);
